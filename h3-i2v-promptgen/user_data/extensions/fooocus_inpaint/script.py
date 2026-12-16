"""Inpaint: a TextGen tab that writes the prompts for Fooocus's Inpaint or Outpaint tab.

Show the picture, say what the masked area should become; the vision model writes the three Fooocus boxes
(Prompt, Inpaint Additional Prompt, Negative Prompt) and the tab shows the settings for the chosen method.
It uses the H3 I2V tab's engine (h3_i2v_director: model, ⚙ settings, history).

Enable with --extensions h3_i2v_director fooocus_inpaint (or in the Session tab).
"""

import importlib.util
import sys
import time
from pathlib import Path

import gradio as gr

from modules import shared
from modules.logging_colors import logger

HERE = Path(__file__).resolve().parent
DIRECTOR = "h3_i2v_director"


def _load_local(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


fc = _load_local("fooocus_inpaint_core", "fooocus_core.py")
core = fc.core

params = {
    "display_name": "Inpaint",
    "is_tab": True,
}

_engine_ref = {"module": None}


def _engine():
    """The H3 I2V tab's script module (model connection, settings, picture handling, history)."""
    if _engine_ref["module"] is not None:
        return _engine_ref["module"]
    module = sys.modules.get(f"user_ext_{DIRECTOR}")
    if module is None:
        path = HERE.parent / DIRECTOR / "script.py"
        spec = importlib.util.spec_from_file_location(f"user_ext_{DIRECTOR}", path)
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        module.setup()
        logger.info("Inpaint: the H3 I2V tab is off; using its engine from here")
    _engine_ref["module"] = module
    return module


def setup():
    if DIRECTOR not in (getattr(shared.args, "extensions", None) or []):
        _engine()


METHOD_BY_LABEL = {fc.AUTO: "auto", **{v: k for k, v in fc.METHODS.items()}}
NEGATIVE_BY_LABEL = {"Write one": "auto", "None": "none"}


def _marked(img, mask):
    """The picture with the mask (white = the area Fooocus redraws) shown as a red tint, for the model."""
    from PIL import Image

    img = img.convert("RGB")
    m = mask.convert("L").resize(img.size).point(lambda v: 255 if v > 127 else 0)
    if m.getbbox() is None:
        return img, False   # an all-black mask marks nothing
    tinted = Image.blend(img, Image.new("RGB", img.size, (255, 0, 0)), 0.45)
    return Image.composite(tinted, img, m), True


def _request(method_label, outpaint, area, idea, style, negative, notes, n_images, has_mask):
    return fc.InpaintRequest(idea=idea or "", area=area or "", method=METHOD_BY_LABEL.get(method_label, "default"),
                             outpaint=list(outpaint or []), style=style or "",
                             negative=NEGATIVE_BY_LABEL.get(negative, "auto"), image_notes=notes or "",
                             n_images=n_images, has_mask=has_mask).clamp()


def _run(req, encoded, cfg):
    """Write the three boxes, check them, and let the model fix them once if needed.

    Yields ("progress", label, answer), then ("done", fields, notes, issues, checks, first answer)
    or ("stopped", answer)."""
    e = _engine()
    if cfg.get("backend") != "openai" and e._style() == "rewriter":
        raise e.H3Error("The MiniMax H3 Rewriter only writes H3 video prompts: load another model (⚙).")
    system = fc.load_system_prompt()
    turns = [("user", fc.build_user_message(req), len(encoded))]
    best, best_score, first = None, None, None
    for attempt in (1, 2):
        label = "Writing" if attempt == 1 else "Fixing (second pass)"
        answer = ""
        yield ("progress", label, answer)
        for _reasoning, answer in e._stream(system, turns, encoded, cfg):
            yield ("progress", label, answer)
        if e._stop.is_set():
            yield ("stopped", answer)
            return
        text = core.split_reasoning(answer)[1]
        if first is None:
            first = text.strip()
        fixed, notes = fc.autofix(fc.parse_answer(text), req)
        issues, found = fc.validate(fixed, req), fc.checks(fixed, req)
        score = sum(i.level == "error" for i in issues) + sum(c.repair and not c.ok for c in found)
        if best is None or score < best_score:
            best, best_score = (fixed, notes, issues, found), score
        if score == 0 or not cfg["auto_repair"] or attempt == 2:
            break
        turns = turns + [("assistant", fc.as_text(fixed)), ("user", fc.build_fix_message(issues, found), 0)]
    yield ("done", *best, first)


def _encode(img, mask, blind):
    """([(data URI, tokens)], picture marked with the mask?)"""
    e = _engine()
    if img is None or blind:
        return [], False
    marked = False
    if mask is not None:
        img, marked = _marked(img, mask)
    return [e._image_data_uri(img, e.params["max_image_side"])], marked


def generate(img, mask, method_label, outpaint, area, idea, style, negative, notes):
    """Yields (prompt, additional, negative, first answer, settings, report, status)."""
    e = _engine()
    e._stop.clear()
    cfg = e._cfg()
    keep = gr.update()
    if img is None and not (notes or "").strip():
        yield keep, keep, keep, keep, keep, "", "❌ Add the picture first."
        return
    blind = bool(img is not None and cfg["backend"] == "textgen" and shared.model is not None
                 and not getattr(shared, "is_multimodal", False))
    if blind and not (notes or "").strip():
        yield keep, keep, keep, keep, keep, "", "❌ The model is loaded without its vision file: load it again (⚙)."
        return
    stop_reason = fc.blocked_reason(idea, area)
    if stop_reason:
        yield keep, keep, keep, keep, keep, "", f"❌ {stop_reason}"
        return
    try:
        encoded, marked = _encode(img, mask, blind)
        req = _request(method_label, outpaint, area, idea, style, negative, notes, len(encoded), marked)
        settings = fc.settings_markdown(req)
        last, result = 0.0, None
        for event in _run(req, encoded, cfg):
            if event[0] == "progress":
                _, label, answer = event
                if time.time() - last > 0.2:
                    last = time.time()
                    yield keep, keep, keep, keep, settings, "", f"⏳ {label}… {len(answer.split())} words"
            elif event[0] == "stopped":
                yield keep, keep, keep, keep, settings, "", "⏹ Stopped."
                return
            else:
                result = event[1:]
        fields, fix_notes, issues, found, first = result
        held_back = fc.blocked_output(fields)
        if not held_back and not any(fields.values()) and fc._BODY_RE.search(fc._no_baby_bump(req.idea)):
            held_back = ("The model answered N/A: it sees a girl, boy or child in the masked area, and this tab "
                         "doesn't write sexual, nude, underwear or pregnancy edits for them.")
        if held_back:
            yield "", "", "", "", settings, "", f"❌ {held_back}"
            return
        yield (fields["prompt"] or "", fields["additional"] or "", fields["negative"] or "", first, settings,
               fc.report_markdown(issues, fix_notes, found), e.done_status(issues, found, fc.as_text(fields),
                                                                            first))
    except e.H3Error as exc:
        yield keep, keep, keep, keep, keep, "", f"❌ {exc}"
    except Exception as exc:
        logger.exception("Inpaint failed")
        yield keep, keep, keep, keep, keep, "", f"❌ {type(exc).__name__}: {exc}"


def describe(img, mask):
    e = _engine()
    if img is None:
        yield from e.describe_pictures([])
        return
    marked_img, marked = _marked(img, mask) if mask is not None else (img, False)
    extra = "The red-tinted part is the area that will be redrawn: describe it in extra detail." if marked else ""
    yield from e.describe_pictures([marked_img], extra)


def recheck(prompt, additional, negative, method_label, outpaint, area, idea, style, neg_choice, notes):
    req = _request(method_label, outpaint, area, idea, style, neg_choice, notes, 1, False)
    given = {"prompt": prompt, "additional": additional, "negative": negative}
    fields, fix_notes = fc.autofix(dict(given), req)
    # the boxes as they were go to the box below when Re-check changes them
    before = fc.as_text(given) if fc.as_text(given) != fc.as_text(fields) else gr.update()
    return (fields["prompt"], fields["additional"], fields["negative"], before, fc.settings_markdown(req),
            fc.report_markdown(fc.validate(fields, req), fix_notes, fc.checks(fields, req)))


def ui():
    e = _engine()
    status_model = e.model_bar()
    with gr.Row():
        with gr.Column(scale=5):
            with gr.Row():
                img = gr.Image(type="pil", label="Picture", sources=["upload", "clipboard"], height=240)
                mask = gr.Image(type="pil", label="Mask (optional, white = redraw)", sources=["upload", "clipboard"],
                                height=240)
            idea = gr.Textbox(label="Masked area becomes", lines=2,
                              placeholder="e.g. red leather jacket / long wavy hair, auburn / add a cat on the sofa")
            area = gr.Textbox(label="Area you mask (optional)", max_lines=1, placeholder="e.g. her jacket, the sky")
            method = gr.Radio([fc.AUTO] + list(fc.METHODS.values()), value=fc.AUTO, label="Method")
            with gr.Row():
                outpaint = gr.CheckboxGroup(list(fc.OUTPAINT), value=[], label="Outpaint (optional)")
                negative = gr.Radio(list(NEGATIVE_BY_LABEL), value="Write one", label="Negative")
            style = gr.Textbox(label="Style", placeholder="from the picture", max_lines=1)
            with gr.Accordion("Picture notes", open=False):
                notes = gr.Textbox(show_label=False, lines=4, placeholder="what the model sees (Describe), or your own notes")
                with gr.Row():
                    describe_btn = gr.Button("👁 Describe", size="sm")
                    clear_notes = gr.Button("Clear", size="sm")
                describe_status = gr.Markdown("")
            with gr.Row():
                generate_btn = gr.Button("Generate", variant="primary")
                stop_btn = gr.Button("Stop", variant="stop", scale=0, min_width=90)
            status = gr.Markdown("")

        with gr.Column(scale=5):
            out_prompt = gr.Textbox(label="Prompt", lines=4, show_copy_button=True, interactive=True)
            out_additional = gr.Textbox(label="Inpaint Additional Prompt", lines=2, show_copy_button=True,
                                        interactive=True)
            out_negative = gr.Textbox(label="Negative Prompt", lines=2, show_copy_button=True, interactive=True)
            settings = gr.Markdown(fc.settings_markdown(fc.InpaintRequest()))
            report = gr.Markdown("")
            recheck_btn = gr.Button("Re-check", size="sm")
            first = gr.Textbox(label="Model's answer before fixes", lines=3, max_lines=20, show_copy_button=True,
                               interactive=False)

    def _settings(m, out, a, i):
        return fc.settings_markdown(_request(m, out, a, i, "", "Write one", "", 0, False))

    for trigger in (method.change, outpaint.change, idea.blur, area.blur):
        trigger(_settings, [method, outpaint, area, idea], settings, queue=False)
    save = e.history("inpaint", {"idea": idea, "area": area, "method": method, "outpaint": outpaint,
                                 "negative_choice": negative, "style": style, "notes": notes, "prompt": out_prompt,
                                 "additional": out_additional, "negative": out_negative, "first": first},
                     {"picture": img, "mask": mask})
    inputs = [img, mask, method, outpaint, area, idea, style, negative, notes]
    generate_btn.click(generate, inputs, [out_prompt, out_additional, out_negative, first, settings, report,
                                          status]).then(save, save.inputs, None, queue=False).then(
        e.model_status, None, status_model, queue=False)
    describe_btn.click(describe, [img, mask], [notes, describe_status]).then(save, save.inputs, None, queue=False)
    clear_notes.click(lambda: "", None, notes, queue=False)
    stop_btn.click(e.stop, None, None, queue=False)
    recheck_btn.click(recheck, [out_prompt, out_additional, out_negative, method, outpaint, area, idea, style, negative,
                                notes], [out_prompt, out_additional, out_negative, first, settings, report]).then(
        save, save.inputs, None, queue=False)
    e.put_tabs_first()
