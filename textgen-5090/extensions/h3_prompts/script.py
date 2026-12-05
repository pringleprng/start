"""MiniMax H3 prompt writer: a TextGen tab that turns an idea into a MiniMax H3 video prompt.

MiniMax H3 expects prompts in the format of its own prompt rewriter
(H3-Context-IR), which MiniMax does not release. Its prompt-writing guide is
public, though, so this tab gives that guide to the model loaded in TextGen and
lets it do the rewriting: type an idea, optionally attach pictures, and copy the
finished prompt into H3.

The model is reached through TextGen's own API on this PC (127.0.0.1, --api),
so the tab works with whichever model is loaded, including its vision projector
for attached pictures.

Official guide: https://github.com/MiniMax-AI/MiniMax-H3/tree/main/skills/h3-prompt-writing
It is downloaded into the guide/ folder next to this file (by the installer, or
with the button in the tab). Until then a short built-in summary is used.
"""

import base64
import io
import json
import mimetypes
import os
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import gradio as gr

from modules import shared

params = {
    "display_name": "MiniMax H3",
    "is_tab": True,
}

EXT_DIR = Path(__file__).resolve().parent
GUIDE_DIR = EXT_DIR / "guide"
BUILTIN_GUIDE = EXT_DIR / "builtin_guide.md"
GUIDE_BASE_URL = "https://raw.githubusercontent.com/MiniMax-AI/MiniMax-H3/main/skills/h3-prompt-writing/"
GUIDE_FILES = {  # local name -> path in the repository
    "SKILL.md": "SKILL.md",
    "base-en.txt": "references/base-en.txt",
    "ref-en.txt": "references/ref-en.txt",
}
MAX_GUIDE_BYTES = 1_000_000
MAX_PICTURES = 9            # H3 takes up to 9 reference images
MAX_IMAGE_SIDE = 1536       # pictures are scaled down to this before the model sees them

MODES = [
    ("Auto (pick the mode from what I give)", "auto"),
    ("Text to video (T2VA)", "T2VA"),
    ("First frame to video (I2VA): Picture 1 is the first frame", "I2VA"),
    ("First + last frame (FL2VA): Picture 1 first, Picture 2 last", "FL2VA"),
    ("Last frame to video (L2VA): Picture 1 is the last frame", "L2VA"),
    ("References (Ref2VA): pictures, videos or audio as references", "Ref2VA"),
    ("Ask a question about H3 prompting", "question"),
]
MODE_BY_LABEL = dict(MODES)
MODE_TEXT = {
    "auto": "choose the best mode from the request and the attached pictures",
    "T2VA": "T2VA (text to video; no picture is a frame of the video)",
    "I2VA": "I2VA (<Picture 1> is the first frame of the video)",
    "FL2VA": "FL2VA (<Picture 1> is the first frame, <Picture 2> is the last frame)",
    "L2VA": "L2VA (<Picture 1> is the last frame of the video)",
    "Ref2VA": "Ref2VA (full-reference mode; pictures, videos and audio are references)",
}

SYSTEM_TEMPLATE = """You are an expert prompt writer for MiniMax H3, a model that generates video with sound, 4 to 15 seconds long. You do the job of MiniMax's own prompt rewriter (H3-Context-IR): you turn a person's idea, plus any pictures they attach, into the final H3 prompt, following the official guide below exactly.

How to work:
1. Choose the mode: T2VA (text only), I2VA (Picture 1 is the first frame), FL2VA (Picture 1 is the first frame and Picture 2 the last frame), L2VA (Picture 1 is the last frame) or Ref2VA (pictures, videos or audio are references for characters, places, objects, style, motion, voice or music). If the person names a mode, use it.
2. Use the guide's final prompt structure for that mode, with exactly its field names, section order, labels, shot markers, time stamps and dialogue tags.
3. Fit the timeline to the requested video length: every cut time lies inside it, and the action fills it.
4. Be concrete. Describe what is seen and heard: composition, people and their clothing, setting, light, actions, camera movement (type, amplitude, speed) and sounds. Avoid empty words such as "cinematic masterpiece" or "beautiful". Where the idea is vague, invent fitting details, but never contradict it.
5. When pictures are attached, study them and describe their people, clothing, objects, setting, style and composition faithfully, so that the video matches them.
6. Write every section in English. Keep dialogue, lyrics and visible on-screen text verbatim in the language the person gave them.

Reply with the final H3 prompt only: no title, no explanation, no markdown and no code fences. If the person asks a question about H3 prompting instead of asking for a prompt, answer it clearly and briefly in plain text, with a short example when it helps.

===== H3 PROMPT GUIDE ({source}) =====

{guide}
"""

# The stop flag of the generation that runs now. Each run gets its own flag, so
# a run that was stopped keeps its flag set even when a new run starts.
_current = {"stop": threading.Event()}


# ---------------------------------------------------------------------------
# Guide
# ---------------------------------------------------------------------------
def load_guide():
    """Returns (guide text, description of its source)."""
    if all((GUIDE_DIR / name).is_file() for name in GUIDE_FILES):
        parts = []
        for name in GUIDE_FILES:
            text = (GUIDE_DIR / name).read_text(encoding="utf-8", errors="replace").strip()
            parts.append(f"----- {name} -----\n{text}")
        return "\n\n".join(parts), "official MiniMax guide"
    return BUILTIN_GUIDE.read_text(encoding="utf-8").strip(), "built-in summary"


def guide_status():
    _, source = load_guide()
    if source.startswith("official"):
        stamp = time.strftime("%Y-%m-%d", time.localtime((GUIDE_DIR / "base-en.txt").stat().st_mtime))
        return f"Guide: the official MiniMax H3 prompt guide (downloaded {stamp})."
    return "Guide: a short built-in summary. Click **Download the official guide** for the full version."


def download_guide():
    """Fetches the official guide files from GitHub. Returns a status message."""
    fetched = {}
    try:
        for name, rel in GUIDE_FILES.items():
            req = urllib.request.Request(GUIDE_BASE_URL + rel, headers={"User-Agent": "textgen-5090-h3-prompts"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = resp.read(MAX_GUIDE_BYTES + 1)
            if not data or len(data) > MAX_GUIDE_BYTES:
                raise ValueError(f"unexpected size for {name}")
            fetched[name] = data.decode("utf-8")
    except Exception as exc:
        return f"Could not download the guide ({exc}). The current guide is kept.\n\n" + guide_status()

    GUIDE_DIR.mkdir(parents=True, exist_ok=True)
    for name, text in fetched.items():
        tmp = GUIDE_DIR / (name + ".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, GUIDE_DIR / name)
    return "Downloaded the newest official guide.\n\n" + guide_status()


# ---------------------------------------------------------------------------
# Request building
# ---------------------------------------------------------------------------
def picture_paths(files):
    paths = []
    for f in files or []:
        path = f if isinstance(f, str) else getattr(f, "name", None) or getattr(f, "path", None)
        if path:
            paths.append(path)
    return paths[:MAX_PICTURES]


def image_data_url(path):
    """Reads a picture, scales it down if it is large, and returns a data: URL."""
    try:
        from PIL import Image

        with Image.open(path) as img:
            img.load()
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            if max(img.size) > MAX_IMAGE_SIDE:
                img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=92)
            return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        mime = mimetypes.guess_type(path)[0] or "image/png"
        with open(path, "rb") as fh:
            return f"data:{mime};base64," + base64.b64encode(fh.read()).decode("ascii")


def build_request_text(mode, idea, duration, n_pictures, other_refs):
    if mode == "question":
        return "Question about writing MiniMax H3 prompts:\n" + idea.strip()

    lines = [
        f"Mode: {MODE_TEXT[mode]}.",
        f"Video length: {duration} seconds (S.SS = {duration:.2f}).",
    ]
    if n_pictures:
        labels = ", ".join(f"<Picture {i}>" for i in range(1, n_pictures + 1))
        lines.append(f"Attached pictures, in the order shown: {labels}.")
    else:
        lines.append("No pictures are attached.")
    if other_refs.strip():
        lines.append("Other reference files that will be given to H3 (you cannot see them; the person describes them):\n"
                     + other_refs.strip())
    lines.append("")
    lines.append("Idea:\n" + idea.strip())
    lines.append("")
    lines.append("Write the final H3 prompt.")
    return "\n".join(lines)


def user_message(text, pictures):
    if not pictures:
        return {"role": "user", "content": text}
    content = [{"type": "image_url", "image_url": {"url": image_data_url(p)}} for p in pictures]
    content.append({"type": "text", "text": text})
    return {"role": "user", "content": content}


# ---------------------------------------------------------------------------
# Talking to TextGen's API
# ---------------------------------------------------------------------------
def api_url():
    base = os.environ.get("TG5090_H3_API") or f"http://127.0.0.1:{getattr(shared.args, 'api_port', 5000)}"
    return base.rstrip("/") + "/v1/chat/completions"


def stream_completion(messages, thinking, stop_flag):
    """Yields ('reasoning' | 'content', text) pieces from TextGen's API."""
    payload = {
        "messages": messages,
        "mode": "instruct",
        "stream": True,
        "max_tokens": 16384 if thinking else 4096,
        "enable_thinking": bool(thinking),
        # Qwen's settings for exact, format-following work. Other models cope too.
        "temperature": 0.7,
        "top_p": 0.95 if thinking else 0.8,
        "top_k": 20,
        "min_p": 0.0,
        "presence_penalty": 0.0 if thinking else 1.0,
    }
    headers = {"Content-Type": "application/json"}
    api_key = getattr(shared.args, "api_key", None)
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(api_url(), data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST")
    resp = urllib.request.urlopen(req, timeout=900)
    try:
        for raw in resp:
            if stop_flag.is_set():
                break
            line = raw.decode("utf-8", errors="replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                chunk = json.loads(data)
            except ValueError:
                continue
            if "error" in chunk:
                raise RuntimeError(chunk["error"].get("message", str(chunk["error"])) if isinstance(chunk["error"], dict) else str(chunk["error"]))
            for choice in chunk.get("choices") or []:
                delta = choice.get("delta") or {}
                if delta.get("reasoning_content"):
                    yield "reasoning", delta["reasoning_content"]
                if delta.get("content"):
                    yield "content", delta["content"]
    finally:
        resp.close()  # closing the connection also stops the generation in TextGen


def strip_wrapping(text):
    """Removes code fences or a stray leading label the model may add."""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else ""
        if t.rstrip().endswith("```"):
            t = t.rstrip()[:-3]
    return t.strip()


def explain_error(exc):
    if isinstance(exc, urllib.error.HTTPError):
        try:
            body = json.loads(exc.read().decode("utf-8", errors="replace"))
            detail = body.get("detail") or body.get("error") or body
            if isinstance(detail, dict):
                detail = detail.get("message", detail)
        except Exception:
            detail = exc.reason
        if exc.code in (400, 500, 503) and "model" in str(detail).lower():
            return f"No model is loaded. Load one in the **Model** tab first. ({detail})"
        return f"TextGen's API returned an error {exc.code}: {detail}"
    if isinstance(exc, urllib.error.URLError):
        return ("Could not reach TextGen's API on this PC. It starts with TextGen when `--api` is set "
                f"(START.bat does that). Details: {exc.reason}")
    return f"Something went wrong: {exc}"


# ---------------------------------------------------------------------------
# Event handlers
# ---------------------------------------------------------------------------
def run(messages, thinking, prefix_status):
    """Shared streaming loop. Yields (prompt, thoughts, status, messages)."""
    _current["stop"].set()          # a run still going in the background ends
    stop_flag = threading.Event()
    _current["stop"] = stop_flag
    prompt, thoughts = "", ""
    started = time.time()
    yield "", "", prefix_status + " Waiting for the model...", messages
    try:
        for kind, piece in stream_completion(messages, thinking, stop_flag):
            if kind == "reasoning":
                thoughts += piece
                yield prompt, thoughts, f"Thinking... ({len(thoughts.split())} words so far)", messages
            else:
                prompt += piece
                yield prompt, thoughts, "Writing the prompt...", messages
    except Exception as exc:
        yield prompt, thoughts, explain_error(exc), messages
        return

    final = strip_wrapping(prompt)
    if stop_flag.is_set():
        yield final, thoughts, "Stopped.", messages
        return
    if not final:
        hint = " It only thought; try again, or untick *Let the model think first*." if thoughts else ""
        yield final, thoughts, "The model returned no prompt. Is a model loaded in the **Model** tab?" + hint, messages
        return
    history = messages + [{"role": "assistant", "content": final}]
    words = len(final.split())
    yield final, thoughts, f"Done in {time.time() - started:.0f} s: {words} words. Copy it with the button at the top right of the box.", history


def generate(mode_label, duration, idea, files, other_refs, thinking):
    mode = MODE_BY_LABEL.get(mode_label, "auto")
    if not (idea or "").strip():
        yield gr.update(), gr.update(), "Type your idea (or your question) first.", []
        return
    pictures = picture_paths(files) if mode != "question" else []
    guide, source = load_guide()
    system = {"role": "system", "content": SYSTEM_TEMPLATE.format(guide=guide, source=source)}
    text = build_request_text(mode, idea, int(duration), len(pictures), other_refs or "")
    try:
        messages = [system, user_message(text, pictures)]
    except Exception as exc:
        yield gr.update(), gr.update(), f"Could not read a picture: {exc}", []
        return
    yield from run(messages, thinking, f"Using the {source}.")


def revise(change, messages, thinking):
    if not messages or messages[-1].get("role") != "assistant":
        yield gr.update(), gr.update(), "Write a prompt first, then describe what to change.", messages or []
        return
    if not (change or "").strip():
        yield gr.update(), gr.update(), "Describe what to change.", messages
        return
    request = ("Revise your prompt: " + change.strip() +
               "\nKeep everything else, follow the guide, and reply with the complete revised H3 prompt only.")
    yield from run(messages + [{"role": "user", "content": request}], thinking, "Revising.")


def stop():
    _current["stop"].set()


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------
def ui():
    gr.Markdown(
        "### MiniMax H3 prompt writer\n"
        "Describe the video you want (or ask a question about H3 prompts). The loaded model writes it as a "
        "MiniMax H3 prompt following MiniMax's official prompt guide. Copy the result into H3."
    )
    with gr.Row():
        with gr.Column(scale=1):
            mode = gr.Dropdown(choices=[label for label, _ in MODES], value=MODES[0][0], label="Mode")
            duration = gr.Slider(minimum=4, maximum=15, step=1, value=6, label="Video length (seconds)")
            idea = gr.Textbox(lines=8, label="Your idea or question",
                              placeholder="e.g. A fisherman pulls a glowing jellyfish out of the sea at night; "
                                          "he whispers \"You again?\" Slow, moody, rain.")
            files = gr.File(file_count="multiple", file_types=["image"], type="filepath",
                            label=f"Pictures (optional, up to {MAX_PICTURES}; the order is Picture 1, 2, 3...)")
            other_refs = gr.Textbox(lines=3, label="Reference videos or audio you will give H3 (optional)",
                                    placeholder="e.g. Video 1: a skateboard trick filmed from a low tracking angle.\n"
                                                "Audio 1: a calm male narrator, for the voice.")
            thinking = gr.Checkbox(value=True, label="Let the model think first (slower, follows the guide better)")
            with gr.Row():
                go = gr.Button("Write the H3 prompt", variant="primary")
                halt = gr.Button("Stop")
        with gr.Column(scale=1):
            output = gr.Textbox(lines=22, max_lines=60, label="H3 prompt", show_copy_button=True, interactive=True,
                                elem_id="h3-prompt-output")
            status = gr.Markdown(guide_status())
            change = gr.Textbox(lines=2, label="Change something",
                                placeholder="e.g. Make it 10 seconds, add a second shot from above, no music.")
            redo = gr.Button("Revise the prompt")
            with gr.Accordion("The model's thinking", open=False):
                thoughts = gr.Textbox(lines=12, max_lines=40, label="Thinking", show_label=False, interactive=False,
                                      elem_id="h3-prompt-thinking")
            with gr.Accordion("Guide", open=False):
                gr.Markdown("The tab uses MiniMax's official H3 prompt-writing guide from "
                            "[GitHub](https://github.com/MiniMax-AI/MiniMax-H3/tree/main/skills/h3-prompt-writing). "
                            "Download it again to pick up MiniMax's updates.")
                fetch = gr.Button("Download the official guide")

    history = gr.State([])
    outputs = [output, thoughts, status, history]
    go.click(generate, [mode, duration, idea, files, other_refs, thinking], outputs)
    redo.click(revise, [change, history, thinking], outputs)
    # Stop only raises the flag: the running request then ends at the next
    # piece of text and closes its connection, which stops TextGen too.
    halt.click(stop, None, None)
    fetch.click(download_guide, None, status)
