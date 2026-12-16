"""H3 POV: a TextGen tab that writes MiniMax H3 image-to-video prompts in which the camera is the girl's
eyes: the picture shows her and the video snaps into her point of view, or the picture is already her view.

It uses the H3 I2V tab's engine (h3_i2v_director: model, ⚙ settings, checks, history); only the rules
(pov_system_prompt.md) and the POV checks (pov_core.py) are its own.

Enable with --extensions h3_i2v_director h3_pov_eyes (or in the Session tab).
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


pov = _load_local("h3_pov_eyes_core", "pov_core.py")
core = pov.core

params = {
    "display_name": "H3 POV",
    "is_tab": True,
}

_engine_ref = {"module": None}


def _engine():
    """The H3 I2V tab's script module: model connection, settings, picture handling, fix loop, history.

    TextGen loads it as user_ext_h3_i2v_director when that tab is enabled; if only this tab is
    enabled, it is loaded here once and set up the same way (settings, newer llama-server, auto-load)."""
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
        logger.info("H3 POV: the H3 I2V tab is off; using its engine from here")
    _engine_ref["module"] = module
    return module


def setup():
    # With the director enabled, TextGen sets it up itself (it may come after this tab in the list).
    if DIRECTOR not in (getattr(shared.args, "extensions", None) or []):
        _engine()


# --------------------------------------------------------------------------------------
# Callbacks
# --------------------------------------------------------------------------------------

MODE_BY_LABEL = {v: k for k, v in pov.MODES.items()}
HEAD_BY_LABEL = {v[0]: k for k, v in pov.HEAD.items()}
HANDS_BY_LABEL = {v[0]: k for k, v in pov.HANDS.items()}


def _request(mode_label, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music, music_text,
             silent, style, notes, n_images):
    try:
        snap = float(str(snap_at).split()[0])
    except (ValueError, IndexError):
        snap = 1.0
    return pov.PovRequest(
        idea=idea or "", mode=MODE_BY_LABEL.get(mode_label, "snap"), who=who or "girl", snap_at=snap,
        duration=duration, head=HEAD_BY_LABEL.get(head, "steady"), hands=HANDS_BY_LABEL.get(hands, "auto"),
        dialogue=dialogue or "", dialogue_language=dialogue_language or "",
        music=_engine().MUSIC_BY_LABEL.get(music, "none"), music_text=music_text or "", silent=bool(silent),
        style=style or "", image_notes=notes or "", n_images=n_images,
    ).clamp()


def _run(preq, encoded, cfg):
    """The H3 I2V write -> check -> fix loop with the POV rules and checks."""
    return _engine()._pipeline(preq.core_request(), encoded, cfg, system=pov.load_system_prompt(),
                               message=pov.build_user_message(preq),
                               validate=lambda prompt, _req: pov.validate(prompt, preq),
                               checks=lambda prompt, _req: pov.checks(prompt, preq), brief=pov.rewriter_brief(preq))


def generate(img1, mode_label, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music,
             music_text, silent, style, notes):
    """Yields (prompt, first answer, report, status)."""
    e = _engine()
    e._stop.clear()
    cfg = e._cfg()
    keep = gr.update()
    if img1 is None and not (notes or "").strip():
        yield keep, keep, "", "❌ Add the picture first."
        return
    stop_reason = core.blocked_reason(f"{idea or ''} {dialogue or ''}")
    if stop_reason:
        yield keep, keep, "", f"❌ {stop_reason}"
        return
    blind = bool(img1 is not None and cfg["backend"] == "textgen" and shared.model is not None
                 and not getattr(shared, "is_multimodal", False))
    if blind and not (notes or "").strip():
        yield keep, keep, "", "❌ The model is loaded without its vision file: load it again (⚙)."
        return
    preq = _request(mode_label, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music,
                    music_text, silent, style, notes, 0 if (blind or img1 is None) else 1)
    try:
        encoded = [] if (blind or img1 is None) else [e._image_data_uri(img1, e.params["max_image_side"])]
        last, result = 0.0, None
        for event in _run(preq, encoded, cfg):
            if event[0] == "progress":
                _, label, answer = event
                if time.time() - last > 0.2:
                    last = time.time()
                    yield core.split_reasoning(answer)[1], keep, "", f"⏳ {label}… {len(answer.split())} words"
            elif event[0] == "stopped":
                yield core.split_reasoning(event[1])[1], keep, "", "⏹ Stopped."
                return
            else:
                result = event[1:]
        fixed, fix_notes, issues, found, first = result
        held_back = core.blocked_output(fixed)
        if held_back:
            yield "", "", "", f"❌ {held_back}"
            return
        yield (fixed, first, pov.report_markdown(issues, fix_notes, fixed, found),
               e.done_status(issues, found, fixed, first))
    except e.H3Error as exc:
        yield keep, keep, "", f"❌ {exc}"
    except Exception as exc:
        logger.exception("H3 POV failed")
        yield keep, keep, "", f"❌ {type(exc).__name__}: {exc}"


def describe(img1):
    yield from _engine().describe_pictures([img1] if img1 is not None else [])


def recheck(prompt, img1, mode_label, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music,
            music_text, silent, style, notes):
    preq = _request(mode_label, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music,
                    music_text, silent, style, notes, 1)
    fixed, fix_notes = core.autofix(prompt or "", preq.core_request())
    before = prompt if (prompt or "").strip() != fixed.strip() else gr.update()
    return fixed, before, pov.report_markdown(pov.validate(fixed, preq), fix_notes, fixed, pov.checks(fixed, preq))


# --------------------------------------------------------------------------------------
# UI
# --------------------------------------------------------------------------------------

def ui():
    e = _engine()
    status_model = e.model_bar()
    with gr.Row():
        with gr.Column(scale=5):
            img1 = gr.Image(type="pil", label="Picture", sources=["upload", "clipboard"], height=240)
            mode = gr.Radio(list(pov.MODES.values()), value=pov.MODES["snap"], show_label=False)
            with gr.Row():
                who = gr.Textbox("girl", label="Whose eyes", max_lines=1)
                snap_at = gr.Dropdown([f"{t:g} s" for t in pov.SNAP_TIMES], value="1 s", label="Snap at")
                duration = gr.Slider(core.MIN_SECONDS, core.MAX_SECONDS, value=5, step=1, label="Seconds")
            idea = gr.Textbox(label="Idea", lines=3, placeholder="what happens, what she sees and does")
            with gr.Row():
                head = gr.Dropdown([v[0] for v in pov.HEAD.values()], value=pov.HEAD["steady"][0], label="Head")
                hands = gr.Dropdown([v[0] for v in pov.HANDS.values()], value=pov.HANDS["auto"][0], label="Hands")
            with gr.Accordion("Sound, dialogue, style", open=False):
                dialogue = gr.Textbox(label="Dialogue (word for word; hers come from behind the camera)", lines=2,
                                      placeholder="Woman: Careful, it's hot.")
                with gr.Row():
                    music = gr.Radio(list(e.MUSIC_BY_LABEL), value="No music", label="Music")
                    silent = gr.Checkbox(False, label="Complete silence")
                music_text = gr.Textbox(label="Music", visible=False, placeholder="slow solo piano")
                with gr.Row():
                    dialogue_language = gr.Textbox(label="Dialogue language", placeholder="from the lines")
                    style = gr.Textbox(label="Style", placeholder="from the picture")
            with gr.Accordion("Picture notes", open=False):
                notes = gr.Textbox(show_label=False, lines=5, placeholder="what the model sees (Describe), or your own notes")
                with gr.Row():
                    describe_btn = gr.Button("👁 Describe", size="sm")
                    clear_notes = gr.Button("Clear", size="sm")
                describe_status = gr.Markdown("")
            with gr.Row():
                generate_btn = gr.Button("Generate", variant="primary")
                stop_btn = gr.Button("Stop", variant="stop", scale=0, min_width=90)
            status = gr.Markdown("")

        with gr.Column(scale=5):
            prompt = gr.Textbox(label="H3 POV prompt", lines=20, max_lines=60, show_copy_button=True, interactive=True)
            report = gr.Markdown("")
            recheck_btn = gr.Button("Re-check", size="sm")
            first = gr.Textbox(label="Model's answer before fixes", lines=4, max_lines=30, show_copy_button=True,
                               interactive=False)

    mode.change(lambda m: gr.update(visible=MODE_BY_LABEL.get(m) == "snap"), mode, snap_at, queue=False)
    music.change(lambda m: gr.update(visible=m == "Describe it"), music, music_text, queue=False)
    request_inputs = [mode, who, snap_at, idea, duration, head, hands, dialogue, dialogue_language, music, music_text,
                      silent, style, notes]
    save = e.history("pov", {"mode": mode, "who": who, "snap_at": snap_at, "duration": duration, "idea": idea,
                             "head": head, "hands": hands, "dialogue": dialogue, "dialogue_language": dialogue_language,
                             "music": music, "music_text": music_text, "silent": silent, "style": style,
                             "notes": notes, "prompt": prompt, "first": first},
                     {"picture": img1})
    generate_btn.click(generate, [img1] + request_inputs, [prompt, first, report, status]).then(
        save, save.inputs, None, queue=False).then(e.model_status, None, status_model, queue=False)
    describe_btn.click(describe, img1, [notes, describe_status]).then(save, save.inputs, None, queue=False)
    clear_notes.click(lambda: "", None, notes, queue=False)
    stop_btn.click(e.stop, None, None, queue=False)
    recheck_btn.click(recheck, [prompt, img1] + request_inputs, [prompt, first, report]).then(
        save, save.inputs, None, queue=False)
    e.put_tabs_first()
