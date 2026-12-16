"""H3 I2V: a TextGen tab that turns a plain-language idea plus a picture into a MiniMax H3 (Hailuo 3)
image-to-video prompt in the official H3 format. The loaded vision model writes it; the tab fixes and
checks the structure (h3_core.py).

This module is also the engine the H3 POV and Inpaint tabs use: model loading (h3_system.py), the
model connection, the ⚙ settings panel and the tab history.

Enable with --extensions h3_i2v_director (or in the Session tab).
"""

import base64
import importlib.util
import io
import json
import os
import re
import stat
import sys
import threading
import time
from pathlib import Path

import gradio as gr
import requests

from modules import shared
from modules.logging_colors import logger

HERE = Path(__file__).resolve().parent


def _load_local(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


core = _load_local("h3_i2v_director_core", "h3_core.py")
sysinfo = _load_local("h3_i2v_director_system", "h3_system.py")

SETTINGS_FILE = HERE / "settings.json"
MIN_LLAMA_BUILD = 12653  # llama.cpp fixes for Inkling 2 (tokenizer #32799, looped-MoE experts #32807)

params = {
    "display_name": "H3 I2V",
    "is_tab": True,
    "backend": "textgen",               # "textgen" = the model loaded in TextGen; "openai" = a server URL
    "api_url": "http://127.0.0.1:8080/v1",
    "api_key": "",
    "api_model": "",
    "thinking": "off",
    "temperature": 0.8,
    "top_p": 0.95,
    "min_p": 0.05,
    "max_tokens": 2048,
    "auto_repair": True,
    "max_image_side": 1024,
    "llama_server_path": "",            # optional newer llama-server for TextGen's llama.cpp loader
    "model_file": "",                   # Inkling GGUF in user_data/models (empty = auto-detect)
    "mmproj_file": "",                  # its vision projector in user_data/mmproj (empty = auto-detect)
    "gpu_profile": "fit",               # fit / full (see h3_system.PROFILES)
    "vram_budget_gb": 6.5,              # VRAM Inkling may use in the "fit" profile (model + vision + context)
    "ctx_size": 12288,                  # rules + picture + answer + a repair pass need about 9k tokens
    "autoload": False,                  # load Inkling when TextGen starts
    "preset": "",                       # a choice from h3_system.MODEL_PRESETS ("" = the picked files)
}
SAVED_KEYS = ("backend", "api_url", "api_key", "api_model", "thinking", "temperature", "top_p", "min_p",
              "max_tokens", "auto_repair", "max_image_side", "llama_server_path", "model_file",
              "mmproj_file", "gpu_profile", "vram_budget_gb", "ctx_size", "autoload", "preset")
PROFILE_BY_LABEL = {v: k for k, v in sysinfo.PROFILES.items()}

BACKENDS = {"TextGen (loaded model)": "textgen", "OpenAI-compatible server (URL)": "openai"}
BACKEND_LABEL = {v: k for k, v in BACKENDS.items()}
MODE_BY_LABEL = {v: k for k, v in core.MODE_LABELS.items()}

_stop = threading.Event()
_override = {"path": None}
_extra_server_flags = []                # added to the next llama-server start (low-VRAM retry)
_server_lines = __import__("collections").deque(maxlen=400)   # llama-server's recent stderr lines
_autoload_pending = threading.Event()   # set from start-up until the auto-load has run
_loaded = {"profile": "", "style": "rules"}   # how the current model was loaded by this tab


class H3Error(Exception):
    pass


# --------------------------------------------------------------------------------------
# Settings and the optional newer llama-server
# --------------------------------------------------------------------------------------

def _load_settings():
    try:
        saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        params.update({k: saved[k] for k in SAVED_KEYS if k in saved})
    except FileNotFoundError:
        pass
    except Exception as exc:  # a broken file must not stop TextGen
        logger.warning(f"H3 I2V Director: could not read {SETTINGS_FILE}: {exc}")


def _find_llama_server():
    """A newer llama-server: params / H3_LLAMA_SERVER, else the newest one under user_data/llama-cpp/."""
    exe = "llama-server.exe" if os.name == "nt" else "llama-server"
    configured = str(params.get("llama_server_path") or os.environ.get("H3_LLAMA_SERVER") or "").strip()
    places = [Path(configured).expanduser()] if configured else [Path(shared.user_data_dir) / "llama-cpp"]
    for place in places:
        if place.is_file():
            return place
        if place.is_dir():
            found = [p for p in place.rglob(exe) if p.is_file()]
            if found:
                return max(found, key=lambda p: (_llama_build(p), p.stat().st_mtime))
    return None


def _llama_build(server_path):
    """The build number from a release folder name like llama-b12655/, or 0."""
    m = re.search(r"llama-b(\d+)", str(server_path))
    return int(m.group(1)) if m else 0


def _translate_flags(cmd):
    """TextGen (mid-2026) passes --no-mmap / --mlock; newer llama.cpp replaced them with --load-mode."""
    cmd = list(cmd)
    no_mmap, mlock = "--no-mmap" in cmd, "--mlock" in cmd
    cmd = [c for c in cmd if c not in ("--no-mmap", "--mlock")]
    if no_mmap or mlock:
        cmd += ["--load-mode", "mlock" if (mlock and no_mmap) else ("mmap+mlock" if mlock else "none")]
    return cmd + list(_extra_server_flags)


class _TeeStderr:
    """llama-server's stderr as TextGen reads it, with each line also kept for the tab's error messages."""

    def __init__(self, stream):
        self._stream = stream
        self._buf = b""

    def read(self, *args):
        chunk = self._stream.read(*args)
        if chunk:
            self._buf += chunk
            while b"\n" in self._buf:
                line, self._buf = self._buf.split(b"\n", 1)
                _server_lines.append(line.decode("utf-8", errors="replace").strip())
        return chunk

    def __getattr__(self, name):
        return getattr(self._stream, name)


_OOM_WORDS = ("out of memory", "failed to allocate", "unable to allocate")


def _server_error():
    """The line of the last llama-server start that says why it stopped, or ''."""
    time.sleep(0.3)  # TextGen's reader thread may still be catching up
    lines = [re.sub(r"^[\d.]+\s+[IWED]\s+", "", ln) for ln in list(_server_lines)]
    for words in (_OOM_WORDS[:1], _OOM_WORDS, ("unknown model architecture", "error loading model"), (" error", "failed")):
        for ln in reversed(lines):
            if any(w in ln.lower() for w in words):
                return ln[:300]
    return ""


def _is_oom(error):
    return any(w in (error or "").lower() for w in _OOM_WORDS)


class _SubprocessShim:
    """Stands in for the subprocess module inside modules.llama_cpp_server."""

    def __init__(self, real):
        self._real = real

    def __getattr__(self, name):
        return getattr(self._real, name)

    def Popen(self, cmd, *args, **kwargs):
        if _override["path"] and isinstance(cmd, list) and cmd and str(cmd[0]) == _override["path"]:
            cmd = _translate_flags(cmd)
        return self._real.Popen(cmd, *args, **kwargs)


def _use_llama_server(path):
    from modules import llama_cpp_server as lcs

    path = Path(path)
    if os.name != "nt":
        try:
            path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
        except OSError:
            pass
    cls = lcs.LlamaServer
    if not hasattr(cls, "_h3_original_init"):
        cls._h3_original_init = cls.__init__

        def __init__(self, model_path, server_path=None):
            cls._h3_original_init(self, model_path, server_path=server_path or _override["path"])

        cls.__init__ = __init__
        lcs.subprocess = _SubprocessShim(lcs.subprocess)
        reader = getattr(lcs, "filter_stderr_with_progress", None)
        if reader is not None:
            lcs.filter_stderr_with_progress = lambda stderr: reader(_TeeStderr(stderr))
    _override["path"] = str(path)
    logger.info(f"H3 I2V Director: TextGen's llama.cpp loader will use {path}")
    build = _llama_build(path)
    if build and build < MIN_LLAMA_BUILD:
        logger.warning(f"H3 I2V Director: llama.cpp b{build} is older than b{MIN_LLAMA_BUILD}, which fixes Inkling 2's "
                       "tokenizer and its expert weights; run the setup script again to update it.")


def _guard_textgen_page_load():
    """TextGen 4.9 quirk (happens with any extension once a model is loaded): on page load its sampler
    filter can get loader None, which prints a KeyError, and the autosave then writes `mode: null`.
    Both are harmless but noisy; treat a missing loader as llama.cpp and a missing mode as instruct."""
    try:
        from modules import loaders
    except Exception:
        return
    original = getattr(loaders, "blacklist_samplers", None)
    if original is None or getattr(original, "_h3_guard", False):
        return

    def blacklist_samplers(loader, dynamic_temperature):
        if loader != "All" and loader not in getattr(loaders, "loaders_samplers", {}):
            loader = "llama.cpp"
        return original(loader, dynamic_temperature)

    blacklist_samplers._h3_guard = True
    loaders.blacklist_samplers = blacklist_samplers
    if shared.settings.get("mode") is None:
        shared.settings["mode"] = "instruct"


_model_loading = threading.Lock()


def _one_load_at_a_time():
    """Two loads at once start two llama-servers that each size themselves to the free VRAM, and one of
    them runs out of memory (TextGen's own Load button pressed while the tab loads Inkling, for example).
    A load that starts while another runs waits for it, and keeps that model if it asked for the same one."""
    from modules import models

    original = models.load_model
    if getattr(original, "_h3_serial", False):
        return

    def load_model(model_name, loader=None):
        waited = not _model_loading.acquire(blocking=False)
        if waited:
            logger.warning(f"H3 I2V Director: a model is already loading; {model_name} waits for it")
            _model_loading.acquire()
        try:
            if waited and shared.model is not None:
                if shared.model_name == model_name:
                    return shared.model, shared.tokenizer
                models.unload_model()
            return original(model_name, loader)
        finally:
            _model_loading.release()

    load_model._h3_serial = True
    for module in list(sys.modules.values()):  # modules that did `from modules.models import load_model`
        if getattr(module, "load_model", None) is original:
            module.load_model = load_model


def _chat_uses_the_loaded_model():
    """TextGen's Chat formats messages with the template in its Parameters tab (a generic Alpaca one unless
    a model was loaded from the Model tab). When the model came from these tabs, Chat uses its own template."""
    try:
        from modules import chat
    except Exception:
        return
    original = chat.chatbot_wrapper
    if getattr(original, "_h3", False):
        return

    def chatbot_wrapper(text, state, *args, **kwargs):
        template = shared.settings.get("instruction_template_str")
        if template and shared.model is not None and shared.model_name == _loaded.get("model"):
            state["instruction_template_str"] = template
        yield from original(text, state, *args, **kwargs)

    chatbot_wrapper._h3 = True
    chat.chatbot_wrapper = chatbot_wrapper


def setup():
    _load_settings()
    _guard_textgen_page_load()
    _one_load_at_a_time()
    _chat_uses_the_loaded_model()
    path = _find_llama_server()
    if path:
        _use_llama_server(path)
    if params.get("autoload") and shared.model is None and not _autoload_pending.is_set():
        _autoload_pending.set()
        threading.Thread(target=_autoload, daemon=True).start()


# --------------------------------------------------------------------------------------
# Loading Inkling with a GPU profile
# --------------------------------------------------------------------------------------

_load_lock = threading.Lock()


def _available_files():
    from modules import utils

    models = [m for m in utils.get_available_models() if m != "None"]
    mmprojs = [m for m in utils.get_available_mmproj() if m != "None"]
    return models, mmprojs


def _chosen_files(model_file="", mmproj_file=""):
    models, mmprojs = _available_files()
    auto_model, auto_mmproj = sysinfo.pick_inkling(models, mmprojs)
    model = model_file if model_file in models else (params["model_file"] if params["model_file"] in models else auto_model)
    mmproj = mmproj_file if mmproj_file in mmprojs else (params["mmproj_file"] if params["mmproj_file"] in mmprojs else auto_mmproj)
    return model, mmproj


def _mmproj_mb(name):
    for folder in (Path(shared.user_data_dir) / "mmproj", Path(shared.args.model_dir)):
        path = folder / name
        if name and path.is_file():
            return path.stat().st_size // (1024 * 1024)
    return 0


def _available_loras():
    folder = Path(shared.user_data_dir) / "loras"
    return sorted(f.name for f in folder.glob("*.gguf")) if folder.is_dir() else []


def _model_choice(model_file="", mmproj_file="", preset=None):
    """(files dict, preset key, preset) for a load: a ready choice from the model list, or the picked files."""
    key = params.get("preset", "") if preset is None and not model_file else (preset or "")
    p = sysinfo.MODEL_PRESETS.get(key)
    if p:
        models, mmprojs = _available_files()
        return sysinfo.preset_files(key, models, mmprojs, _available_loras()), key, p
    model, mmproj = _chosen_files(model_file, mmproj_file)
    return ({"model": model, "mmproj": mmproj, "lora": ""} if model else None), "", None


def load_inkling(model_file="", mmproj_file="", profile_key=None, budget_gb=None, preset=None):
    """Load a model: a choice from the model list (its own vision file, LoRA and GPU setting), or the picked
    files with a GPU profile. Returns a status line (Markdown). (Named for Inkling, the first model it loaded.)"""
    from modules.models import unload_model

    files, key, p = _model_choice(model_file, mmproj_file, preset)
    if not files:
        if p:
            return (f"❌ {p['label']} is not downloaded yet. Run the setup script with `--models {key}` "
                    "(or `--models all`), then press *Refresh lists*.")
        return ("❌ No model found in `user_data/models/`. Download one first (setup script `--models all`), "
                "or pick the file in the list.")
    model, mmproj, lora = files["model"], files["mmproj"], files["lora"]
    all_gpu = bool(p and p.get("gpu") == "all")
    ctx = (p or {}).get("ctx") or params["ctx_size"]
    profile = sysinfo.resolve_profile(profile_key or params["gpu_profile"])
    budget = float(budget_gb if budget_gb is not None else params["vram_budget_gb"])
    if not _load_lock.acquire(blocking=False):
        return "⏳ A model is already being loaded; wait a moment (the status line above updates by itself)."
    vision_note = low_note = ""
    try:
        unload_model()  # measure free VRAM without the previous copy of the model
        load = dict(model=model, profile=profile, budget=budget, lora=lora, all_gpu=all_gpu, ctx=ctx)
        error = _attempt(mmproj=mmproj, **load)
        step = None
        if _is_oom(error):
            # llama.cpp needs big GPU buffers to read a prompt (Inkling's looped layers most of all), and the
            # VRAM that is free changes with Fooocus: try again with small buffers (then, for a model that
            # should sit wholly on the GPU, let llama.cpp keep part of it in RAM within the VRAM budget)
            for step in (ALL_GPU_STEPS if all_gpu else LOW_VRAM_STEPS):
                logger.warning(f"H3 I2V Director: out of GPU memory ({error}); trying again with smaller GPU buffers")
                unload_model()
                error = _attempt(mmproj=mmproj, step=step, **load)
                if not _is_oom(error):
                    break
        if error and mmproj:
            # a vision file that does not fit this model or this llama.cpp, or no room for it: keep the text side
            logger.warning(f"H3 I2V Director: loading with {mmproj} failed ({error}); trying without vision")
            unload_model()
            if not _attempt(mmproj="", step=step, **load):
                vision_note = (f" ⚠️ Not enough free GPU memory for the vision file ({error}), so pictures cannot be "
                               "read: press *Load model* again while Fooocus is idle or closed."
                               if _is_oom(error) else
                               f" ⚠️ The vision file `{mmproj}` did not load ({error}), so pictures cannot be read: "
                               "pick the vision file made for this model and press *Load model*.")
                mmproj = ""
                error = None
        if error:
            hint = ""
            if _is_oom(error):
                hint = (" The GPU is out of memory: close Fooocus or wait until it is idle, then press *Load model*"
                        " (or pick a smaller model).")
            elif "architecture" in error.lower() or not _override["path"]:
                hint = (f" TextGen's built-in llama.cpp is too old for this model: put a llama.cpp release "
                        f"(b{MIN_LLAMA_BUILD} or newer) in `user_data/llama-cpp/` and restart TextGen, "
                        "or run the setup script again.")
            return f"❌ Loading failed: {error}.{hint}"
        if step:
            low_note = (" · low-VRAM mode (the GPU was short of memory, probably Fooocus): slower;"
                        " press *Load model* while Fooocus is idle for full speed")
    finally:
        _load_lock.release()
    if all_gpu and not (step and step.get("fit")):
        where = "all on the GPU (fixed size)"
    elif profile == "fit" or all_gpu:
        where = f"VRAM budget {budget:g} GB, the rest in system RAM"
    else:
        where = "as much as fits on the GPU"
    style = (p or {}).get("style", "rules")
    _loaded.update(profile=where, model=model, style=style, label=(p or {}).get("label", ""), lora=lora)
    name = f"{p['label']}** (`{model}`)" if p else f"`{model}`**"
    return (f"✅ Loaded **{name} with {'`' + mmproj + '`' if mmproj else 'no vision file (no pictures)'}"
            + (f" and the LoRA `{lora}`" if lora else "") + f" · {where}" + low_note + "." + vision_note)


# retries after running out of GPU memory: smaller prompt-reading buffers, and no copies of the weights kept
# in system RAM onto the GPU while reading a prompt (the CPU does that part: slower, but it fits)
LOW_VRAM_STEPS = (
    {"ubatch_size": 512, "cpu_moe": False, "flags": ["--no-op-offload"]},
    {"ubatch_size": 256, "cpu_moe": True, "flags": ["--no-op-offload"]},
)
# the same for a model that normally sits wholly on the GPU: smaller buffers, then part of it in RAM
ALL_GPU_STEPS = (   # the prompt is still read on the GPU (no --no-op-offload: that made it 20x slower)
    {"ubatch_size": 256, "cpu_moe": False, "flags": []},
    {"ubatch_size": 512, "cpu_moe": False, "flags": [], "fit": True},
)
ALL_GPU_UBATCH = 512   # the small models' prompt-reading batch: a smaller GPU buffer than TextGen's 1024, as fast


def _attempt(model, mmproj, profile, budget, step=None, lora="", all_gpu=False, ctx=None):
    """One load. None on success, else a short error text."""
    all_gpu = all_gpu and not (step and step.get("fit"))
    margin = sysinfo.fit_margin_mb("fit" if (step and step.get("fit")) else profile, budget,
                                   _mmproj_mb(mmproj) if mmproj else 0, sysinfo.gpu_info())
    args = sysinfo.load_args(mmproj, ctx or params["ctx_size"], margin)
    if all_gpu:
        args["gpu_layers"] = 999   # TextGen: --gpu-layers 999 --fit off: every layer on the GPU, a fixed size
        args["ubatch_size"] = ALL_GPU_UBATCH
    if step:
        args.update(ubatch_size=step["ubatch_size"], cpu_moe=step["cpu_moe"])
    where = "all on the GPU" if all_gpu else f"profile {profile}, leaving {margin} MiB of VRAM free"
    logger.info(f"H3 I2V Director: loading {model} (mmproj {mmproj or 'none'}{', LoRA ' + lora if lora else ''}, "
                f"{where}{', low-VRAM settings' if step else ''})")
    lora_flags = ["--lora", str(Path(shared.user_data_dir) / "loras" / lora)] if lora else []
    _extra_server_flags[:] = lora_flags + (step["flags"] if step else [])
    try:
        return _try_load(model, args)
    finally:
        _extra_server_flags.clear()


def _style():
    """How the loaded model is prompted: "rewriter" (the H3 Rewriter's own format) or "rules" (the tab's rules)."""
    if shared.model is not None and shared.model_name == _loaded.get("model"):
        return _loaded.get("style", "rules")
    return "rules"


def _try_load(model, args):
    """Load through TextGen. None on success, else a short error text."""
    from modules.api.models import _load_model

    _server_lines.clear()
    data = {"model_name": model, "args": args}
    try:
        # TextGen's API load keeps the previous model's chat template: use this model's own (from the GGUF)
        from modules.models_settings import get_model_metadata
        template = get_model_metadata(model).get("instruction_template_str")
        if template:
            data["instruction_template_str"] = template
    except Exception:
        pass
    try:
        _load_model(data)
    except Exception as exc:
        logger.exception("H3 I2V Director: model load failed")
        detail = _server_error()
        return f"{type(exc).__name__}: {exc}" + (f" (llama.cpp: {detail})" if detail else "")
    if shared.model is None:
        detail = _server_error()
        return f"llama-server stopped: {detail}" if detail else "llama-server did not start (see the TextGen console)"
    return None


def unload_inkling():
    from modules.models import unload_model

    unload_model()
    return "Model unloaded; its GPU memory is free again."


def _ui_is_up(timeout=180):
    """Wait until TextGen's web interface is built and serving (loading a model while TextGen is still
    building its interface mixes up TextGen's own page-load events)."""
    import socket

    if getattr(shared.args, "nowebui", False):
        return True
    port = int(getattr(shared.args, "listen_port", None) or 7860)
    host = getattr(shared.args, "listen_host", None) or "127.0.0.1"
    host = "127.0.0.1" if host in ("0.0.0.0", "::") else host
    end = time.time() + timeout
    while time.time() < end:
        if "interface" in getattr(shared, "gradio", {}):
            try:
                with socket.create_connection((host, port), timeout=1):
                    return True
            except OSError:
                pass
        time.sleep(1)
    return False


def _autoload():
    try:
        _ui_is_up()
        time.sleep(1)
        if shared.model is None:
            logger.info("H3 I2V Director: " + load_inkling())
    finally:
        _autoload_pending.clear()


# --------------------------------------------------------------------------------------
# Talking to the model
# --------------------------------------------------------------------------------------

IMAGE_PATCH = 28  # pixels per vision token side (conservative estimate for Inkling 2's encoder)


def _image_data_uri(img, max_side):
    """(data URI, estimated vision tokens)"""
    from PIL import Image

    img = img.convert("RGB")
    w, h = img.size
    scale = min(1.0, float(max_side) / max(w, h))
    if scale < 1.0:
        img = img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    w, h = img.size
    tokens = -(-w // IMAGE_PATCH) * -(-h // IMAGE_PATCH)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii"), tokens


def _openai_messages(system, turns, uris):
    messages = [{"role": "system", "content": system}] if system else []
    pending = list(uris)
    for turn in turns:
        if turn[0] == "user":
            n = int(turn[2])
            take, pending = pending[:n], pending[n:]
            if take:
                content = [{"type": "image_url", "image_url": {"url": u}} for u in take]
                content.append({"type": "text", "text": turn[1]})
            else:
                content = turn[1]
            messages.append({"role": "user", "content": content})
        else:
            messages.append({"role": "assistant", "content": turn[1]})
    return messages


def _model_vram_mb():
    process = getattr(shared.model, "process", None)
    pid = getattr(process, "pid", None)
    return sysinfo.process_vram_mb(pid) if pid else None


def model_status():
    gpu = sysinfo.gpu_summary(model_vram_mb=_model_vram_mb() if shared.model is not None else None)
    if params["backend"] == "openai":
        return f"Server `{_api_base(params['api_url'])}`  \n{gpu}"
    name = shared.model_name if shared.model_name not in (None, "None") and shared.model is not None else None
    if not name and (_load_lock.locked() or _autoload_pending.is_set()):
        return f"⏳ **Loading the model…**  \n{gpu}"
    if not name:
        return f"**No model loaded** (⚙ → Load)  \n{gpu}"
    vision = "vision" if getattr(shared, "is_multimodal", False) else "**no vision** (load it again)"
    mine = name == _loaded.get("model")
    where = f" · {_loaded['profile']}" if _loaded["profile"] and mine else ""
    return f"**{_loaded['label'] if mine and _loaded.get('label') else name}** · {vision}{where}  \n{gpu}"


def _context_size():
    return int(getattr(shared.model, "n_ctx", 0) or shared.settings.get("truncation_length", 0) or 0)


def _fit_max_tokens(used, wanted):
    """Keep prompt + answer inside the loaded context (TextGen would otherwise cut the prompt's start)."""
    ctx = _context_size()
    if ctx <= 0:
        return int(wanted)
    room = ctx - used - 32
    if room < 400:
        raise H3Error(f"The request needs about {used} tokens, but the model was loaded with a context of {ctx}. "
                      "Load it with *Load model* in *Model and GPU* (12k context), or shorten the idea.")
    return min(int(wanted), room)


def _llama_server_stream(prompt, uris, image_tokens, cfg):
    """Raw Inkling prompt straight to the llama-server TextGen started for the loaded model.

    A fresh connection per request, the exact prompt (TextGen's own prompt handling
    would truncate or re-template it), images as multimodal_data.
    """
    base = f"http://127.0.0.1:{shared.model.port}"
    marker = getattr(shared.model, "media_marker", None) or core.MEDIA_MARKER
    with requests.Session() as session:
        if uris and marker == core.MEDIA_MARKER:
            # newer llama.cpp picks a random picture marker; TextGen normally reads it at load time
            try:
                marker = session.get(f"{base}/props", timeout=10).json().get("media_marker") or marker
            except (requests.RequestException, ValueError):
                pass
        tok = session.post(f"{base}/tokenize", json={"content": prompt, "add_special": False, "parse_special": True},
                           timeout=60)
        tok.raise_for_status()
        max_tokens = _fit_max_tokens(len(tok.json().get("tokens", [])) + image_tokens, cfg["max_tokens"])

        text_prompt = prompt.replace(core.MEDIA_MARKER, marker)
        payload = {
            "prompt": ({"prompt_string": text_prompt, "multimodal_data": [u.split(",", 1)[1] for u in uris]}
                       if uris else text_prompt),
            "n_predict": max_tokens,
            "temperature": float(cfg["temperature"]),
            "top_p": float(cfg["top_p"]),
            "min_p": float(cfg["min_p"]),
            "top_k": 0,
            "repeat_penalty": 1.0,
            "stream": True,
            "cache_prompt": True,
        }
        resp = session.post(f"{base}/completion", json=payload, stream=True, timeout=(10, 900))
        with resp:
            if resp.status_code >= 400:
                raise H3Error(f"llama-server answered {resp.status_code}: {resp.text[:600]}")
            text = ""
            for line in resp.iter_lines():
                if _stop.is_set():
                    break
                if not line:
                    continue
                line = line.decode("utf-8", errors="replace")
                if line.startswith("data: "):
                    line = line[6:]
                try:
                    data = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if data.get("content"):
                    text += data["content"]
                    yield "", text
                if data.get("stop"):
                    break


def _textgen_stream(system, turns, uris, cfg, image_tokens=0):
    if (shared.model is None or shared.model_name in (None, "None")) and (_load_lock.locked() or _autoload_pending.is_set()):
        raise H3Error("The model is still loading. Wait until the status line at the top shows it, then press Generate again.")
    if shared.model is None or shared.model_name in (None, "None"):
        raise H3Error("No model is loaded. Press *Load model* (in the H3 I2V Director tab it is under *Model and GPU*).")
    if uris and not getattr(shared, "is_multimodal", False):
        raise H3Error("The loaded model can't see pictures: no mmproj (vision file) is loaded. Press *Load model* to "
                      "load it again with its vision file (the file is chosen under *Model and GPU* in the H3 I2V "
                      "Director tab).")

    if _style() == "rewriter" and getattr(shared.model, "port", None):
        # the H3 Rewriter LoRA: its trained Qwen chat layout, with each picture right after its caption
        yield from _llama_server_stream(core.chatml_prompt(system, turns), uris, image_tokens, cfg)
        return

    if core.is_inkling(shared.model_name, shared.settings.get("instruction_template_str", "")):
        if getattr(shared.model, "port", None):
            yield from _llama_server_stream(core.inkling_prompt(system, turns, cfg["thinking"]), uris, image_tokens, cfg)
            return
        raise H3Error("Inkling 2 needs the llama.cpp loader (GGUF). Load the GGUF with the llama.cpp loader, "
                      "or switch Backend to an OpenAI-compatible server.")

    # Any other vision model: TextGen renders the model's own chat template.
    from modules.api import completions as oai
    from modules.api.typing import ChatCompletionRequest
    from modules.text_generation import encode

    rough = "\n".join([system] + [t[1] for t in turns])
    max_tokens = _fit_max_tokens(len(encode(rough)[0]) + image_tokens, cfg["max_tokens"])
    body = ChatCompletionRequest(messages=_openai_messages(system, turns, uris), mode="instruct", stream=True,
                                 enable_thinking=cfg["thinking"] != "off",
                                 reasoning_effort="low" if cfg["thinking"] == "off" else cfg["thinking"],
                                 max_tokens=max_tokens, temperature=float(cfg["temperature"]),
                                 top_p=float(cfg["top_p"]), min_p=float(cfg["min_p"]), top_k=0,
                                 repetition_penalty=1.0).__dict__
    reasoning, answer = "", ""
    for chunk in oai.chat_completions_common(body, stream=True, stop_event=_stop):
        choices = chunk.get("choices") or []
        if choices:
            delta = choices[0].get("delta") or {}
            reasoning += delta.get("reasoning_content") or ""
            answer += delta.get("content") or ""
            yield reasoning, answer


def _api_base(url):
    url = (url or "").strip().rstrip("/")
    if url.endswith("/chat/completions"):
        url = url[: -len("/chat/completions")]
    return url if url.endswith("/v1") else url + "/v1"


def _openai_stream(system, turns, uris, cfg):
    payload = {
        "messages": _openai_messages(system, turns, uris),
        "stream": True,
        "max_tokens": int(cfg["max_tokens"]),
        "temperature": float(cfg["temperature"]),
        "top_p": float(cfg["top_p"]),
        "min_p": float(cfg["min_p"]),
        "chat_template_kwargs": {"reasoning_effort": core.TEMPLATE_EFFORT.get(cfg["thinking"], "none")},
    }
    if cfg.get("api_model"):
        payload["model"] = cfg["api_model"]
    headers = {"Content-Type": "application/json"}
    if cfg.get("api_key"):
        headers["Authorization"] = f"Bearer {cfg['api_key']}"
    url = _api_base(cfg["api_url"]) + "/chat/completions"
    try:
        resp = requests.post(url, json=payload, headers=headers, stream=True, timeout=(10, 900))
    except requests.RequestException as exc:
        raise H3Error(f"Could not reach {url}: {exc}. Is llama-server running?") from exc
    with resp:
        if resp.status_code >= 400:
            raise H3Error(f"{url} answered {resp.status_code}: {resp.text[:600]}")
        resp.encoding = "utf-8"
        reasoning, answer = "", ""
        for raw in resp.iter_lines(decode_unicode=True):
            if _stop.is_set():
                break
            if not raw or not raw.startswith("data:"):
                continue
            data = raw[5:].strip()
            if data == "[DONE]":
                break
            try:
                obj = json.loads(data)
            except json.JSONDecodeError:
                continue
            if obj.get("error"):
                raise H3Error(f"Server error: {obj['error']}")
            choices = obj.get("choices") or []
            if choices:
                delta = choices[0].get("delta") or {}
                reasoning += delta.get("reasoning_content") or delta.get("reasoning") or ""
                answer += delta.get("content") or ""
                yield reasoning, answer


def _stream(system, turns, images, cfg):
    """images: [(data URI, estimated tokens)]. Yields (reasoning, answer) so far.

    TextGen keeps a pooled connection to its llama-server that can go stale after a
    stream is cut short; one retry with a fresh request covers that.
    """
    uris = [u for u, _ in images]
    for retry in (False, True):
        try:
            if cfg["backend"] == "openai":
                yield from _openai_stream(system, turns, uris, cfg)
            else:
                yield from _textgen_stream(system, turns, uris, cfg, sum(t for _, t in images))
            return
        except requests.ConnectionError as exc:
            if retry or _stop.is_set():
                raise H3Error(f"Lost the connection to the model server: {exc}") from exc
            logger.warning("H3 I2V Director: connection to the model server dropped, retrying once")
            yield "", ""


# --------------------------------------------------------------------------------------
# Gradio callbacks
# --------------------------------------------------------------------------------------

CFG_KEYS = ("backend", "api_url", "api_key", "api_model", "thinking", "temperature", "top_p", "min_p", "max_tokens",
            "auto_repair")
MUSIC_BY_LABEL = {"No music": "none", "Model chooses": "auto", "Describe it": "custom"}   # shared with H3 POV
SHOTS = ["1", "2", "3", "4", "Auto"]


def _cfg():
    """The model and backend settings (the ⚙ panel, the same in every tab)."""
    return {k: params[k] for k in CFG_KEYS}


def _images_for(mode, img1, img2):
    pics = [img1, img2][: core.IMAGES_NEEDED[mode]]
    return [p for p in pics if p is not None]


def _request(mode_label, idea, duration, aspect, shots, camera, amplitude, speed, dialogue, dialogue_language,
             music, music_text, silent, style, notes, n_images, action=""):
    mode = MODE_BY_LABEL.get(mode_label, "I2VA")
    return core.Request(
        mode=mode, idea=idea or "", duration=duration, aspect_ratio=aspect,
        shots="auto" if str(shots).startswith("Auto") else str(shots).split()[0],
        camera="auto" if str(camera).startswith("Auto") else camera,
        amplitude=amplitude, speed=speed, dialogue=dialogue or "", dialogue_language=dialogue_language or "",
        music=MUSIC_BY_LABEL.get(music, "none"), music_text=music_text or "", silent=bool(silent), style=style or "",
        image_notes=notes or "", n_images=n_images, action=action or "",
    ).clamp()


def _finish(raw_reasoning, raw_answer, req, validate=None):
    reasoning, answer = core.split_reasoning(raw_answer)
    reasoning = "\n\n".join(x for x in (raw_reasoning.strip(), reasoning) if x)
    prompt, discarded = core.extract_prompt(answer)
    if discarded and not reasoning:
        reasoning = discarded
    fixed, notes = core.autofix(prompt, req)
    issues = (validate or core.validate)(fixed, req)
    return fixed, notes, issues, reasoning


def _pipeline(req, encoded, cfg, system=None, message=None, validate=None, checks=None, brief=""):
    """Write the prompt, check it, and let the model fix it once if needed.

    Other tabs (the POV tab) pass their own rules (system), request text (message) and
    check functions (validate(prompt, req) -> issues, checks(prompt, req) -> checks).

    Yields ("progress", label, answer) while the model writes, then
    ("done", prompt, notes, issues, checks, first answer) or ("stopped", answer).
    The first answer is the model's own prompt before any fix.
    """
    if cfg.get("backend") != "openai" and _style() == "rewriter":
        # the H3 Rewriter: its own trained instructions and request layout (another tab's wishes, like the POV
        # camera, go into the request in plain words, as brief); it was trained for greedy decoding
        system, message = core.load_rewriter_system_prompt(), core.rewriter_message(req, brief)
        cfg = dict(cfg, temperature=0.0)
    system = system or core.load_system_prompt()
    checks = checks or core.fidelity
    turns = [("user", message or core.build_user_message(req), len(encoded))]
    best, best_score, first = None, None, None
    for attempt in (1, 2):
        label = "Writing" if attempt == 1 else "Fixing (second pass)"
        reasoning, answer = "", ""
        yield ("progress", label, answer)
        for reasoning, answer in _stream(system, turns, encoded, cfg):
            yield ("progress", label, answer)
        if _stop.is_set():
            yield ("stopped", answer)
            return
        if first is None:   # the model's answer exactly as written (only its thinking left out)
            first = core.split_reasoning(answer)[1].strip()
        fixed, notes, issues, _thoughts = _finish(reasoning, answer, req, validate)
        found = checks(fixed, req)
        score = sum(i.level == "error" for i in issues) + sum(c.repair and not c.ok for c in found)
        if best is None or score < best_score:
            best, best_score = (fixed, notes, issues, found), score
        if score == 0 or not cfg["auto_repair"] or attempt == 2:
            break
        turns = turns + [("assistant", fixed), ("user", core.build_fix_message(issues, found), 0)]
    yield ("done", *best, first)


def done_status(issues, found, fixed=None, first=None):
    changed = "" if fixed is None or first is None else (
        " · fixed (the model's own version is in the box below)" if fixed.strip() != first.strip()
        else " · the model's answer needed no fixes")
    if any(i.level == "error" for i in issues):
        return "⚠️ Done, but the format check still finds problems (below)" + changed + "."
    if any(not c.ok for c in found):
        return "✅ Done" + changed + " · see the notes below."
    return "✅ Done" + changed + "."


def read_action(img):
    """Yields (action, status): the action in an action reference picture, in words (it is not part of the video:
    H3 gets only Picture 1, so the action goes into the prompt as text)."""
    _stop.clear()
    if img is None:
        yield gr.update(), "❌ Add the action picture first."
        return
    cfg = dict(_cfg(), thinking="off", temperature=0.3)
    try:
        encoded = [_image_data_uri(img, params["max_image_side"])]
        text, last = "", 0.0
        for _, text in _stream(core.ACTION_SYSTEM_PROMPT, [("user", core.ACTION_MESSAGE, 1)], encoded, cfg):
            if time.time() - last > 0.2:
                last = time.time()
                yield core.split_reasoning(text)[1].strip(), "⏳ Reading the action…"
        yield core.split_reasoning(text)[1].strip(), "⏹ Stopped." if _stop.is_set() else "✅ Action read; edit it if needed."
    except H3Error as exc:
        yield gr.update(), f"❌ {exc}"
    except Exception as exc:
        logger.exception("H3: reading the action failed")
        yield gr.update(), f"❌ {type(exc).__name__}: {exc}"


def generate(mode_label, img1, img2, idea, duration, aspect, shots, camera, amplitude, speed, dialogue,
             dialogue_language, music, music_text, silent, style, notes, action_img=None, action=""):
    """Yields (prompt, first answer, report, status, action)."""
    keep = gr.update()
    action = (action or "").strip()
    if action_img is not None and not action:
        # read the action picture first; its words go into the request
        for action, status in read_action(action_img):
            yield keep, keep, "", status, action
        if not isinstance(action, str) or not action.strip() or status.startswith(("❌", "⏹")):
            return
    for out in _generate(mode_label, img1, img2, idea, duration, aspect, shots, camera, amplitude, speed, dialogue,
                         dialogue_language, music, music_text, silent, style, notes, action):
        yield (*out, keep)


def _generate(mode_label, img1, img2, idea, duration, aspect, shots, camera, amplitude, speed, dialogue,
              dialogue_language, music, music_text, silent, style, notes, action=""):
    """Yields (prompt, first answer, report, status)."""
    _stop.clear()
    cfg = _cfg()
    keep = gr.update()
    mode = MODE_BY_LABEL.get(mode_label, "I2VA")
    images = _images_for(mode, img1, img2)
    needed = core.IMAGES_NEEDED[mode]
    if len(images) < needed and not (notes or "").strip():
        yield keep, keep, "", f"❌ Add {'both pictures' if needed == 2 else 'the picture'} first."
        return
    if not (idea or "").strip() and mode == "T2VA":
        yield keep, keep, "", "❌ Write your idea first."
        return
    blind = bool(images and cfg["backend"] == "textgen" and shared.model is not None
                 and not getattr(shared, "is_multimodal", False))
    req = _request(mode_label, idea, duration, aspect, shots, camera, amplitude, speed, dialogue, dialogue_language,
                   music, music_text, silent, style, notes, 0 if blind else len(images), action)
    stop_reason = core.blocked_reason(f"{idea or ''} {dialogue or ''} {action or ''}")
    if stop_reason:
        yield keep, keep, "", f"❌ {stop_reason}"
        return
    if blind and not (notes or "").strip():
        yield keep, keep, "", "❌ The model is loaded without its vision file: load it again (⚙)."
        return
    try:
        # without vision, the picture notes stand in for the picture (it is still Picture 1 in the prompt)
        encoded = [] if blind else [_image_data_uri(img, params["max_image_side"]) for img in images]
        last, result = 0.0, None
        for event in _pipeline(req, encoded, cfg):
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
        fixed, fix_notes, issues, checks, first = result
        held_back = core.blocked_output(fixed)
        if held_back:
            yield "", "", "", f"❌ {held_back}"
            return
        yield (fixed, first, core.report_markdown(issues, fix_notes, fixed, checks),
               done_status(issues, checks, fixed, first))
    except H3Error as exc:
        yield keep, keep, "", f"❌ {exc}"
    except Exception as exc:
        logger.exception("H3 I2V failed")
        yield keep, keep, "", f"❌ {type(exc).__name__}: {exc}"


def describe_pictures(images, extra=""):
    """Yields (picture notes, status) for the pictures (PIL); the H3 POV and Inpaint tabs use it too."""
    _stop.clear()
    if not images:
        yield gr.update(), "❌ Add the picture first."
        return
    cfg = dict(_cfg(), thinking="off", temperature=0.3)
    try:
        encoded = [_image_data_uri(img, params["max_image_side"]) for img in images]
        message = core.build_describe_message(len(encoded)) + (f"\n{extra}" if extra else "")
        text, last = "", 0.0
        for _, text in _stream(core.DESCRIBE_SYSTEM_PROMPT, [("user", message, len(encoded))], encoded, cfg):
            if time.time() - last > 0.2:
                last = time.time()
                yield core.split_reasoning(text)[1], "⏳ Looking…"
        yield core.split_reasoning(text)[1], "⏹ Stopped." if _stop.is_set() else "✅ Fix anything wrong; the notes go into the request."
    except H3Error as exc:
        yield gr.update(), f"❌ {exc}"
    except Exception as exc:
        logger.exception("H3: describe failed")
        yield gr.update(), f"❌ {type(exc).__name__}: {exc}"


def describe(mode_label, img1, img2):
    mode = MODE_BY_LABEL.get(mode_label, "I2VA")
    yield from describe_pictures(_images_for(mode, img1, img2) or [p for p in (img1, img2) if p is not None])


def recheck(prompt, mode_label, img1, img2, idea, duration, aspect, shots, camera, amplitude, speed, dialogue,
            dialogue_language, music, music_text, silent, style, notes):
    req = _request(mode_label, idea, duration, aspect, shots, camera, amplitude, speed, dialogue, dialogue_language,
                   music, music_text, silent, style, notes, 0)
    fixed, fix_notes = core.autofix(prompt or "", req)
    # the prompt as it was goes to the box below when Re-check changes it
    before = prompt if (prompt or "").strip() != fixed.strip() else gr.update()
    return fixed, before, core.report_markdown(core.validate(fixed, req), fix_notes, fixed, core.fidelity(fixed, req))


def stop():
    _stop.set()
    shared.stop_everything = True


def save_settings():
    SETTINGS_FILE.write_text(json.dumps({k: params[k] for k in SAVED_KEYS}, indent=2), encoding="utf-8")
    path = _find_llama_server()
    if path:
        _use_llama_server(path)
    return "✅ Saved." + ("" if path or not params["llama_server_path"] else " ⚠️ No llama-server at that path.")


# --------------------------------------------------------------------------------------
# Tab history: each tab's inputs and prompt, kept across TextGen restarts
# --------------------------------------------------------------------------------------

def _history_dir():
    return Path(shared.user_data_dir) / "tab-history"


def _valid_choice(comp, value):
    choices = getattr(comp, "choices", None)
    if not choices:
        return True
    allowed = {c[1] if isinstance(c, (tuple, list)) else c for c in choices}
    return all(v in allowed for v in value) if isinstance(value, list) else value in allowed


def history(name, fields, pictures=None):
    """Keep a tab's inputs and prompt in user_data/tab-history/<name>.json (pictures as <name>-<key>.png):
    written when they change, filled back in when the page opens. Only the latest state, nothing piles up.
    Returns the save function (its inputs in save.inputs), for a tab to call when the model has filled its
    boxes."""
    pictures = pictures or {}
    keys, comps = list(fields), list(fields.values())

    def path(suffix=".json"):
        return _history_dir() / f"{name}{suffix}"

    def save(*values):
        data = {k: v for k, v in zip(keys, values) if isinstance(v, (str, int, float, bool, list))}
        try:
            _history_dir().mkdir(parents=True, exist_ok=True)
            tmp = path(".tmp")
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            tmp.replace(path())
        except OSError as exc:
            logger.warning(f"H3: could not save the {name} tab history: {exc}")

    def save_picture(key, img):
        pic = path(f"-{key}.png")
        try:
            if img is None:
                pic.unlink(missing_ok=True)
            else:
                _history_dir().mkdir(parents=True, exist_ok=True)
                img.save(pic)
        except OSError as exc:
            logger.warning(f"H3: could not save the {name} tab picture: {exc}")

    def restore():
        try:
            data = json.loads(path().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        out = [data[k] if k in data and _valid_choice(c, data[k]) else gr.update() for k, c in zip(keys, comps)]
        for key in pictures:
            pic = path(f"-{key}.png")
            try:
                from PIL import Image

                with Image.open(pic) as im:
                    out.append(im.copy())
            except OSError:
                out.append(gr.update())
        return out

    for comp in comps:   # typing is saved when the box is left; the rest at once
        (comp.blur if isinstance(comp, gr.Textbox) else comp.change)(save, comps, None, queue=False,
                                                                     show_progress="hidden")
    for key, comp in pictures.items():
        comp.change(lambda img, k=key: save_picture(k, img), comp, None, queue=False, show_progress="hidden")
    interface = shared.gradio.get("interface") if isinstance(getattr(shared, "gradio", None), dict) else None
    if interface is not None:
        interface.load(restore, None, comps + list(pictures.values()), show_progress="hidden")
    save.inputs = comps
    return save


# --------------------------------------------------------------------------------------
# UI
# --------------------------------------------------------------------------------------

CSS = """
.h3-bar { align-items: center !important; gap: 6px !important; }
.h3-bar .h3-status p { margin: 0 !important; font-size: 0.9em; }
.h3-gear { max-width: 44px !important; min-width: 44px !important; }
.h3-settings { border: 1px solid var(--border-color-primary); border-radius: 8px; padding: 8px !important; }
"""


def custom_css():
    return CSS


def _preset_label(key, choices):
    p = sysinfo.MODEL_PRESETS.get(key)
    return next((c for c in choices if p and c.startswith(p["label"])), sysinfo.OTHER_PRESET)


def _preset_info(key):
    p = sysinfo.MODEL_PRESETS.get(key)
    if not p:
        return "Any model file with the vision file made for it; the GPU profile applies."
    models, mmprojs = _available_files()
    files = sysinfo.preset_files(key, models, mmprojs, _available_loras())
    if not files:
        return f"{p['note']} **Not downloaded:** setup script `--models {key}`."
    return p["note"]


def _preset_ui_values():
    """(choices, chosen label, model file, vision file) for the settings panel."""
    models, mmprojs = _available_files()
    choices = sysinfo.preset_choices(models, mmprojs, _available_loras())
    key = params.get("preset", "")
    model, mmproj = _chosen_files()
    files = sysinfo.preset_files(key, models, mmprojs, _available_loras()) if key in sysinfo.MODEL_PRESETS else None
    if files:
        model, mmproj = files["model"], files["mmproj"]
    return choices, _preset_label(key, choices), model, mmproj


def model_bar():
    """The model status line and a ⚙ button that opens the model and backend settings (in every tab).
    Returns the status line."""
    with gr.Row(elem_classes="h3-bar"):
        status_model = gr.Markdown(model_status(), elem_classes="h3-status")
        gear = gr.Button("⚙", size="sm", scale=0, min_width=44, elem_classes="h3-gear")
    with gr.Column(visible=False, elem_classes="h3-settings") as panel:
        with gr.Row():
            preset = gr.Dropdown(label="Model", scale=3)
            load_btn = gr.Button("Load", variant="primary", scale=0, min_width=80)
            unload_btn = gr.Button("Unload", scale=0, min_width=80)
        preset_info = gr.Markdown("")
        load_status = gr.Markdown("")
        with gr.Row():
            model_file = gr.Dropdown(label="Model file", scale=3)
            mmproj_file = gr.Dropdown(label="Vision file", scale=3)
            refresh_btn = gr.Button("🔄", scale=0, min_width=44)
        with gr.Row():
            gpu_profile = gr.Radio(list(sysinfo.PROFILES.values()), label="GPU (other files)", scale=3)
            vram_budget = gr.Slider(2, 15, step=0.5, label="VRAM budget (GB)", scale=2)
        with gr.Row():
            autoload = gr.Checkbox(label="Load at start")
            auto_repair = gr.Checkbox(label="Second pass when the format is off")
            thinking = gr.Dropdown(list(core.THINKING_LEVELS), label="Thinking")
        with gr.Row():
            temperature = gr.Slider(0.0, 1.5, step=0.05, label="temperature")
            top_p = gr.Slider(0.0, 1.0, step=0.01, label="top_p")
            min_p = gr.Slider(0.0, 0.5, step=0.01, label="min_p")
            max_tokens = gr.Slider(256, 8192, step=64, label="max tokens")
        with gr.Row():
            backend = gr.Radio(list(BACKENDS), label="Backend")
            api_url = gr.Textbox(label="Server URL", max_lines=1)
            api_key = gr.Textbox(label="API key", type="password", max_lines=1)
            api_model = gr.Textbox(label="Model name", max_lines=1)
        llama_server_path = gr.Textbox(label="llama-server (empty = user_data/llama-cpp/)", max_lines=1)
        with gr.Row():
            save_btn = gr.Button("Save settings", size="sm", scale=0, min_width=140)
            save_status = gr.Markdown("")

    simple = {thinking: ("thinking", str), temperature: ("temperature", float), top_p: ("top_p", float),
              min_p: ("min_p", float), max_tokens: ("max_tokens", int), auto_repair: ("auto_repair", bool),
              autoload: ("autoload", bool), vram_budget: ("vram_budget_gb", float), api_url: ("api_url", str),
              api_key: ("api_key", str), api_model: ("api_model", str),
              llama_server_path: ("llama_server_path", str)}
    panel_comps = [preset, preset_info, model_file, mmproj_file, gpu_profile, backend] + list(simple)

    def panel_values():
        models, mmprojs = _available_files()
        choices, label, model, mmproj = _preset_ui_values()
        return [gr.update(choices=choices, value=label), _preset_info(sysinfo.preset_by_label(label)),
                gr.update(choices=models, value=model or None), gr.update(choices=mmprojs, value=mmproj or None),
                sysinfo.PROFILES[sysinfo.resolve_profile(params["gpu_profile"])],
                BACKEND_LABEL.get(params["backend"], "TextGen (loaded model)")] + \
            [params[key] for key, _conv in simple.values()]

    def toggle(is_open):
        now = not is_open
        return [now, gr.update(visible=now)] + (panel_values() if now else [gr.update()] * len(panel_comps))

    is_open = gr.State(False)
    gear.click(toggle, is_open, [is_open, panel] + panel_comps, queue=False)
    for comp, (key, conv) in simple.items():
        comp.change(lambda v, k=key, c=conv: params.update({k: c(v) if v is not None else params[k]}), comp, None,
                    queue=False, show_progress="hidden")
    gpu_profile.change(lambda v: params.update(gpu_profile=PROFILE_BY_LABEL.get(v, sysinfo.DEFAULT_PROFILE)),
                       gpu_profile, None, queue=False, show_progress="hidden")
    backend.change(lambda b: (params.update(backend=BACKENDS.get(b, "textgen")), model_status())[1], backend,
                   status_model, queue=False, show_progress="hidden")

    def on_preset(label):
        key = sysinfo.preset_by_label(label)
        models, mmprojs = _available_files()
        files = sysinfo.preset_files(key, models, mmprojs, _available_loras()) if key else None
        if not files:
            return gr.update(), gr.update(), _preset_info(key)
        return gr.update(value=files["model"]), gr.update(value=files["mmproj"]), _preset_info(key)

    def on_model_file(model, label):
        """The vision file made for this model; a model outside the chosen entry makes the entry "Other"."""
        vision = sysinfo.pair_mmproj(model or "", _available_files()[1])
        p = sysinfo.MODEL_PRESETS.get(sysinfo.preset_by_label(label))
        same = p and model and (sysinfo.model_family(model) == p.get("family")
                                or (p.get("family") == "Inkling-2-Mini" and "inkling" in model.lower()))
        return (gr.update(value=vision) if vision else gr.update(),
                gr.update() if same or not model else gr.update(value=sysinfo.OTHER_PRESET))

    def load(label, model, mmproj):
        params["preset"] = sysinfo.preset_by_label(label)   # every tab's settings panel shares it
        if params["preset"]:
            return load_inkling(preset=params["preset"])
        return load_inkling(model or "", mmproj or "", preset="")

    preset.change(on_preset, preset, [model_file, mmproj_file, preset_info], queue=False)
    model_file.change(on_model_file, [model_file, preset], [mmproj_file, preset], queue=False)
    load_btn.click(lambda: "⏳ Loading…", None, load_status, queue=False).then(
        load, [preset, model_file, mmproj_file], load_status).then(model_status, None, status_model, queue=False)
    unload_btn.click(unload_inkling, None, load_status).then(model_status, None, status_model, queue=False)
    refresh_btn.click(lambda: panel_values()[:4], None, panel_comps[:4], queue=False)
    save_btn.click(lambda label: (params.update(preset=sysinfo.preset_by_label(label)), save_settings())[1], preset,
                   save_status)
    interface = shared.gradio.get("interface") if isinstance(getattr(shared, "gradio", None), dict) else None
    if interface is not None:   # keep the status line current (the model loads in the background at start-up)
        interface.load(model_status, None, status_model, every=10, show_progress="hidden")
    return status_model


TAB_ORDER = ("H3 I2V", "H3 POV", "Inpaint")


def put_tabs_first():
    """Show these tabs above Chat in the sidebar; the first of them is the one the page opens on.

    TextGen adds extension tabs after its own, and Gradio groups the page's tabs into one tab list when the
    page is finished (Blocks.fill_expected_parents), in the order they were made. Each of these tabs calls
    this at the end of its ui(), so the ones that exist move to the front, in TAB_ORDER."""
    root = shared.gradio.get("interface") if isinstance(getattr(shared, "gradio", None), dict) else None
    children = getattr(root, "children", None)
    if not isinstance(children, list):
        return
    ours = [b for name in TAB_ORDER for b in children if isinstance(b, gr.Tab) and getattr(b, "label", None) == name]
    if not ours:
        return
    rest = [b for b in children if all(b is not o for o in ours)]
    first = next((i for i, b in enumerate(rest) if isinstance(b, gr.Tab)), len(rest))
    children[:] = rest[:first] + ours + rest[first:]


def ui():
    status_model = model_bar()
    with gr.Row():
        with gr.Column(scale=5):
            mode = gr.Radio(list(core.MODE_LABELS.values()), value=core.MODE_LABELS["I2VA"], show_label=False)
            with gr.Row():
                img1 = gr.Image(type="pil", label="Picture 1 (first frame)", sources=["upload", "clipboard"], height=240)
                img2 = gr.Image(type="pil", label="Picture 2 (last frame)", sources=["upload", "clipboard"], height=240,
                                visible=False)
            idea = gr.Textbox(label="Idea", lines=3, placeholder="what happens, in your words")
            with gr.Row():
                duration = gr.Slider(core.MIN_SECONDS, core.MAX_SECONDS, value=5, step=1, label="Seconds")
                shots = gr.Dropdown(SHOTS, value="1", label="Shots")
                aspect = gr.Dropdown(["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], value="adaptive",
                                     label="Aspect")
            with gr.Row():
                camera = gr.Dropdown(["Auto"] + list(core.CAMERA_MOVES), value="Static Shot", label="Camera")
                amplitude = gr.Dropdown(["auto", "small", "medium", "large"], value="auto", label="Amplitude")
                speed = gr.Dropdown(["auto", "slow", "normal", "fast"], value="auto", label="Speed")
            with gr.Accordion("Action from a picture", open=False):
                with gr.Row():
                    action_img = gr.Image(type="pil", label="Action reference", sources=["upload", "clipboard"],
                                          height=200)
                    with gr.Column():
                        action = gr.Textbox(label="Action (read from the picture; edit it if needed)", lines=5,
                                            placeholder="Generate reads it from the picture, or press Read")
                        read_btn = gr.Button("👁 Read", size="sm")
                action_status = gr.Markdown("")
            with gr.Accordion("Sound, dialogue, style", open=False):
                dialogue = gr.Textbox(label="Dialogue (word for word)", lines=2,
                                      placeholder="Woman: I get off at the next station.")
                with gr.Row():
                    music = gr.Radio(list(MUSIC_BY_LABEL), value="No music", label="Music")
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
            prompt = gr.Textbox(label="H3 prompt", lines=20, max_lines=60, show_copy_button=True, interactive=True)
            report = gr.Markdown("")
            recheck_btn = gr.Button("Re-check", size="sm")
            first = gr.Textbox(label="Model's answer before fixes", lines=4, max_lines=30, show_copy_button=True,
                               interactive=False)

    def on_mode(m):
        key = MODE_BY_LABEL.get(m)
        return (gr.update(visible=key == "FL2VA"),
                gr.update(label="Picture 1 (last frame)" if key == "L2VA" else "Picture 1 (first frame)",
                          visible=key != "T2VA"))

    mode.change(on_mode, mode, [img2, img1], queue=False)
    music.change(lambda m: gr.update(visible=m == "Describe it"), music, music_text, queue=False)

    request_inputs = [mode, img1, img2, idea, duration, aspect, shots, camera, amplitude, speed, dialogue,
                      dialogue_language, music, music_text, silent, style, notes]
    # a new action picture needs reading again
    action_img.upload(lambda: "", None, action, queue=False)
    action_img.clear(lambda: "", None, action, queue=False)
    save = history("i2v", {"mode": mode, "idea": idea, "duration": duration, "shots": shots, "aspect": aspect,
                           "camera": camera, "amplitude": amplitude, "speed": speed, "dialogue": dialogue,
                           "dialogue_language": dialogue_language, "music": music, "music_text": music_text,
                           "silent": silent, "style": style, "notes": notes, "action": action, "prompt": prompt,
                           "first": first},
                   {"picture1": img1, "picture2": img2, "action": action_img})
    generate_btn.click(generate, request_inputs + [action_img, action], [prompt, first, report, status, action]).then(
        save, save.inputs, None, queue=False).then(model_status, None, status_model, queue=False)
    describe_btn.click(describe, [mode, img1, img2], [notes, describe_status]).then(save, save.inputs, None,
                                                                                    queue=False)
    clear_notes.click(lambda: "", None, notes, queue=False)
    read_btn.click(read_action, action_img, [action, action_status]).then(save, save.inputs, None, queue=False)
    stop_btn.click(stop, None, None, queue=False)
    recheck_btn.click(recheck, [prompt] + request_inputs, [prompt, first, report]).then(save, save.inputs, None,
                                                                                        queue=False)
    put_tabs_first()
