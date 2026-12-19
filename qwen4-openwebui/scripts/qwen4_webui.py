"""Helper for the Qwen4 + Open WebUI build.

It runs on the Python that the installer sets up for Open WebUI. Commands:

  probe <file.gguf> [<part2.gguf> ...]
      Read GGUF metadata (a partial download is enough) and print JSON:
      architecture, context length, hidden size, and whether the file
      carries Qwen's built-in MTP head. For a vision projector (mmproj) it
      also reports the size it projects to.

  launch --config <config.json> [-- <extra llama-server flags>]
      Start llama-server (127.0.0.1 only) and Open WebUI, which is reachable
      on this PC and, unless the install is local-only, on your network.
      Open WebUI has its own sign-in. If llama-server runs out of GPU memory
      while loading, the context is halved and it starts again.
      --images also starts ComfyUI (when installed) for image generation and
      keeps VRAM free for it; without it, Open WebUI's image option is off.

  has-account --config <config.json>
      Exit code 0 when Open WebUI already has an account.

  first-run --config <config.json>
      Reads the e-mail, name and password (one per line) from stdin, starts
      Open WebUI once to create that admin account, adds the Qwen4 presets
      and stops it again. The password is never written to disk.

  reset-password --config <config.json>
      Sets a new password for the admin account and signs out every browser.
"""

import argparse
import copy
import getpass
import http.client
import ipaddress
import json
import os
import re
import socket
import sqlite3
import struct
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
import webbrowser
from pathlib import Path

# ---------------------------------------------------------------------------
# GGUF probe
# ---------------------------------------------------------------------------
GGUF_MAGIC = b"GGUF"
_SIMPLE = {
    0: "<B", 1: "<b", 2: "<H", 3: "<h", 4: "<I", 5: "<i",
    6: "<f", 7: "<?", 10: "<Q", 11: "<q", 12: "<d",
}
_STRING = 8
_ARRAY = 9
_MAX_STRING = 64 * 1024 * 1024


class Truncated(Exception):
    """The file ended before the part we wanted to read."""


class _Reader:
    def __init__(self, f):
        self.f = f

    def read(self, n):
        data = self.f.read(n)
        if len(data) != n:
            raise Truncated()
        return data

    def u32(self):
        return struct.unpack("<I", self.read(4))[0]

    def u64(self):
        return struct.unpack("<Q", self.read(8))[0]

    def raw_string(self):
        n = self.u64()
        if n > _MAX_STRING:
            raise ValueError(f"implausible string length {n}; not a valid GGUF file")
        return self.read(n)

    def value(self, vtype):
        if vtype in _SIMPLE:
            fmt = _SIMPLE[vtype]
            return struct.unpack(fmt, self.read(struct.calcsize(fmt)))[0]
        if vtype == _STRING:
            return self.raw_string().decode("utf-8", "replace")
        if vtype == _ARRAY:
            etype = self.u32()
            count = self.u64()
            if etype in _SIMPLE:
                size = struct.calcsize(_SIMPLE[etype]) * count
                while size > 0:
                    chunk = min(size, 8 * 1024 * 1024)
                    self.read(chunk)
                    size -= chunk
            elif etype == _STRING:
                for _ in range(count):
                    self.raw_string()
            else:
                raise ValueError(f"unsupported GGUF array element type {etype}")
            return {"array_length": count}
        raise ValueError(f"unknown GGUF value type {vtype}")


def read_gguf(path):
    info = {"kv": {}, "kv_complete": False, "tensors_complete": False, "nextn_tensors": 0}
    with open(path, "rb") as f:
        r = _Reader(f)
        try:
            if r.read(4) != GGUF_MAGIC:
                raise ValueError("not a GGUF file (bad magic)")
            version = r.u32()
            if version < 2:
                raise ValueError(f"GGUF version {version} is too old")
            tensor_count = r.u64()
            kv_count = r.u64()
            for _ in range(kv_count):
                key = r.raw_string().decode("utf-8", "replace")
                value = r.value(r.u32())
                if key == "tokenizer.chat_template":
                    value = {"string_length": len(value)}
                info["kv"][key] = value
            info["kv_complete"] = True
            for _ in range(tensor_count):
                name = r.raw_string().decode("utf-8", "replace")
                r.read(8 * r.u32())
                r.read(4 + 8)
                if ".nextn." in name:
                    info["nextn_tensors"] += 1
            info["tensors_complete"] = True
        except Truncated:
            pass
    return info


def _find_suffix(kv, suffix):
    for key, value in kv.items():
        if key.endswith(suffix):
            return value
    return None


def probe(paths):
    parts = [read_gguf(Path(p)) for p in paths]
    kv = parts[0]["kv"]
    try:
        nextn_layers = int(_find_suffix(kv, ".nextn_predict_layers") or 0)
    except (TypeError, ValueError):
        nextn_layers = 0
    split_count = kv.get("split.count") or 1
    all_read = all(p["tensors_complete"] for p in parts) and len(parts) >= int(split_count)
    nextn_tensors = sum(p["nextn_tensors"] for p in parts)
    # When every tensor name was read, the head's tensors must be there too:
    # llama.cpp refuses draft-mtp for a file that has the key but lost the head.
    if nextn_layers <= 0:
        has_mtp = False
    elif all_read:
        has_mtp = nextn_tensors > 0
    else:
        has_mtp = True
    arch = kv.get("general.architecture")
    return {
        "ok": True,
        "metadata_complete": parts[0]["kv_complete"],
        "architecture": arch,
        "name": kv.get("general.name"),
        "context_length": _find_suffix(kv, ".context_length"),
        "embedding_length": kv.get(f"{arch}.embedding_length") if arch else None,
        "projection_dim": kv.get("clip.vision.projection_dim"),
        "has_mtp": has_mtp,
        "split_count": split_count,
    }


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
def log(message):
    print(message, flush=True)


def load_config(path):
    """config.json, written by the installer. "{root}" is the install folder,
    so a moved install keeps working."""
    path = Path(path).resolve()
    cfg = json.loads(path.read_text(encoding="utf-8-sig"))
    root = str(path.parent)

    def expand(value):
        if isinstance(value, str):
            return value.replace("{root}", root)
        if isinstance(value, list):
            return [expand(v) for v in value]
        if isinstance(value, dict):
            return {k: expand(v) for k, v in value.items()}
        return value

    cfg = expand(cfg)
    cfg["root"] = root
    return cfg


def clean_env():
    env = dict(os.environ)
    for key in ("PYTHONPATH", "PYTHONHOME", "WEBUI_ADMIN_EMAIL", "WEBUI_ADMIN_PASSWORD", "WEBUI_ADMIN_NAME"):
        env.pop(key, None)
    env["PYTHONUTF8"] = "1"
    env["PYTHONNOUSERSITE"] = "1"
    return env


# Open WebUI reads these on its first start and saves them in its database;
# from then on the database (its Admin Panel) wins. sync_saved_settings keeps
# the one setting the launcher owns, the llama-server address, up to date.
def webui_env(cfg):
    data = Path(cfg["data_dir"])
    env = clean_env()
    env.update({
        "DATA_DIR": str(data),
        "HF_HOME": str(data / "cache" / "huggingface"),
        "WEBUI_NAME": cfg.get("webui_name") or "Qwen4",
        # The one model: llama-server on this PC. No Ollama.
        "ENABLE_OLLAMA_API": "False",
        "ENABLE_OPENAI_API": "True",
        "OPENAI_API_BASE_URLS": f"http://127.0.0.1:{cfg['llama_port']}/v1",
        "OPENAI_API_KEYS": "none",
        # Marked as llama.cpp: see LLAMA_CONNECTION.
        "OPENAI_API_CONFIGS": json.dumps({"0": LLAMA_CONNECTION}),
        "DEFAULT_MODELS": cfg["alias"],
        # Titles are written without thinking, so they take a second, not a
        # long think: by the No thinking preset, or with extra models by the
        # chat's own model (see sync_system_model). Tags and follow-up
        # suggestions are off: llama.cpp serves one request at a time, and
        # they would run after every reply.
        "TASK_MODEL_EXTERNAL": "" if configured_extras(cfg) else NO_THINKING_ID,
        "TASK_MODEL_PARAMS": json.dumps(TITLE_PARAMS if configured_extras(cfg) else {}),
        "ENABLE_TITLE_GENERATION": "True",
        "ENABLE_TAGS_GENERATION": "False",
        "ENABLE_FOLLOW_UP_GENERATION": "False",
        "ENABLE_AUTOCOMPLETE_GENERATION": "False",
        # Web search with DuckDuckGo (no key needed); switch it on per chat
        # (Web Search under +, off in new chats). Then the model can also open
        # pages, including ones on your local network (http://192.168.x.x/...)
        # unless the installer's -NoLanFetch is used. Servers on this PC itself
        # (llama-server, ComfyUI) stay out of its reach.
        "ENABLE_WEB_SEARCH": "True",
        # Your own SearXNG with -SearxngUrl (see sync_searxng), else DuckDuckGo.
        "WEB_SEARCH_ENGINE": "searxng" if searxng_query_url(cfg) else "duckduckgo",
        "SEARXNG_QUERY_URL": searxng_query_url(cfg),
        "ENABLE_LOCAL_WEB_FETCH": "False" if cfg.get("lan_fetch") is False else "True",
        "WEB_FETCH_FILTER_LIST": THIS_PC_BLOCKS,
        # Accounts: the installer creates yours; nobody else can sign up
        # (add people in Admin Panel > Users).
        "ENABLE_SIGNUP": "False",
        "DEFAULT_USER_ROLE": "pending",
        # API keys for apps (Settings > Profile > API keys).
        "ENABLE_API_KEYS": "True",
        "ENABLE_COMMUNITY_SHARING": "False",
        # No time limit on a reply: long webpages and long thinking take minutes.
        "AIOHTTP_CLIENT_TIMEOUT": "",
        "GLOBAL_LOG_LEVEL": os.environ.get("GLOBAL_LOG_LEVEL") or "WARNING",
        # Hides the "BertModel LOAD REPORT ... UNEXPECTED" table printed when the
        # document-search model loads: a harmless leftover key, not an error.
        "TRANSFORMERS_VERBOSITY": "error",
        "USER_AGENT": "qwen4-openwebui",
        "ANONYMIZED_TELEMETRY": "False",
        "DO_NOT_TRACK": "True",
        "SCARF_NO_ANALYTICS": "True",
    })
    return env


def webui_command(host, port):
    # Run Open WebUI's own command line ("open-webui serve") on this Python.
    code = "import sys; from open_webui import app; sys.argv[0] = 'open-webui'; app()"
    return [sys.executable, "-c", code, "serve", "--host", host, "--port", str(port)]


LOCAL_URL = re.compile(r"^https?://(127\.0\.0\.1|localhost):\d+/v1/?$", re.I)
# Open WebUI's connection type "llama.cpp" (Admin Panel > Settings >
# Connections). With it, Open WebUI sends Qwen4's earlier thinking back with
# the chat (as reasoning_content), as Qwen4's chat template expects
# (preserve_thinking is on by default); otherwise every earlier answer reaches
# the model with an empty think block, and its plan is lost between a tool
# call and the answer. It also shows which model is loaded and lets Continue
# carry on a cut-off reply cleanly.
LLAMA_CONNECTION = {"enable": True, "provider": "llama.cpp"}
# Blocked for the model's web tools (Open WebUI adds cloud metadata and the like).
THIS_PC_BLOCKS = "!127.0.0.0/8,!::1,!localhost,!0.0.0.0/8"
# Titles and other background tasks without thinking (llama.cpp: any model).
TITLE_PARAMS = {"reasoning_effort": "off"}


def searxng_query_url(cfg):
    """Open WebUI's SearXNG Query URL for the installer's -SearxngUrl, or ""."""
    url = str(cfg.get("searxng_url") or "").strip().rstrip("/")
    if not url:
        return ""
    if "://" not in url:
        url = "https://" + url
    return url if url.endswith("/search") or "?" in url else url + "/search"


def sync_searxng(cfg):
    """With -SearxngUrl, Open WebUI's Web Search uses that SearXNG (for pages,
    and image search for pictures): set once per address, so a choice you make
    later in Admin Panel > Settings > Web Search stays. Without it any more,
    the search goes back to DuckDuckGo if it still uses the address given."""
    path = db_path(cfg)
    if not path.exists():
        return
    marker = Path(cfg["data_dir"]) / "qwen4-searxng.txt"
    try:
        applied = marker.read_text(encoding="utf-8").strip() if marker.exists() else ""
    except OSError:
        applied = ""
    wanted = searxng_query_url(cfg)
    if wanted == applied:
        return
    now, back = int(time.time()), False
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            def put(key, value):
                text = json.dumps(value)
                if conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = ?", (text, now, key)).rowcount == 0:
                    conn.execute("INSERT INTO config (key, value, updated_at) VALUES (?, ?, ?)", (key, text, now))
            if wanted:
                put("web.search.engine", "searxng")
                put("web.search.searxng_query_url", wanted)
            else:
                row = conn.execute("SELECT value FROM config WHERE key = 'web.search.searxng_query_url'").fetchone()
                engine = conn.execute("SELECT value FROM config WHERE key = 'web.search.engine'").fetchone()
                if row and json.loads(row[0]) == applied and engine and json.loads(engine[0]) == "searxng":
                    put("web.search.engine", "duckduckgo")
                    back = True
            conn.commit()
        if wanted:
            marker.write_text(wanted, encoding="utf-8")
            log(f"[launcher] Web Search now uses your SearXNG ({wanted}), for pages and pictures.")
        else:
            marker.unlink(missing_ok=True)
            if back:
                log("[launcher] Web Search uses DuckDuckGo again.")
    except (sqlite3.Error, OSError, ValueError) as exc:
        log(f"[launcher] Could not set SearXNG for Web Search: {exc}")


def sync_saved_settings(cfg):
    """Point Open WebUI's saved connection at this llama-server port (it may
    have changed with -LlamaPort since the database was made), and mark it as
    llama.cpp (LLAMA_CONNECTION) unless you chose a type for it yourself.
    Other saved connections are left alone."""
    path = Path(cfg["data_dir"]) / "webui.db"
    if not path.exists():
        return
    url = f"http://127.0.0.1:{cfg['llama_port']}/v1"
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            row = conn.execute("SELECT value FROM config WHERE key = 'openai.api_base_urls'").fetchone()
            if not row:
                return
            urls = json.loads(row[0]) if isinstance(row[0], str) else row[0]
            if not isinstance(urls, list):
                return
            fixed = [url if isinstance(u, str) and LOCAL_URL.match(u) else u for u in urls] or [url]
            now = int(time.time())
            if fixed != urls:
                conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'openai.api_base_urls'",
                             (json.dumps(fixed), now))
            row = conn.execute("SELECT value FROM config WHERE key = 'openai.api_configs'").fetchone()
            configs = (json.loads(row[0]) if isinstance(row[0], str) else row[0]) if row else {}
            if isinstance(configs, dict):
                marked = dict(configs)
                for i, u in enumerate(fixed):
                    entry = marked.get(str(i))
                    entry = dict(entry) if isinstance(entry, dict) else {}
                    if isinstance(u, str) and LOCAL_URL.match(u) and not entry.get("provider"):
                        marked[str(i)] = {**LLAMA_CONNECTION, **entry, "provider": LLAMA_CONNECTION["provider"]}
                if marked != configs:
                    if row:
                        conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'openai.api_configs'",
                                     (json.dumps(marked), now))
                    else:
                        conn.execute("INSERT INTO config (key, value, updated_at) VALUES ('openai.api_configs', ?, ?)",
                                     (json.dumps(marked), now))
                    log("[launcher] Open WebUI's connection to llama-server is now of type llama.cpp: "
                        "Qwen4 sees its earlier thinking again.")
            conn.commit()
    except (sqlite3.Error, ValueError) as exc:
        log(f"[launcher] Could not check Open WebUI's saved settings: {exc}")


def sync_system_model(cfg):
    """Chat titles are written without thinking. With Qwen4 alone, by the No
    thinking preset. With extra models, by the chat's own model with thinking
    off: the preset would load Qwen4 in place of the model in use, and back.
    Only the launcher's own values are changed; a model you chose yourself
    (Admin Panel > Settings > Interface) is kept."""
    path = db_path(cfg)
    if not path.exists():
        return
    want = ("", TITLE_PARAMS) if configured_extras(cfg) else (NO_THINKING_ID, {})
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            rows = dict(conn.execute("SELECT key, value FROM config WHERE key IN"
                                     " ('system_model.external', 'system_model.params')").fetchall())
            if "system_model.external" not in rows:
                return
            try:
                model = json.loads(rows["system_model.external"]) if rows["system_model.external"] else ""
            except ValueError:
                return
            params = json_dict(rows.get("system_model.params"))
            ours = (model == NO_THINKING_ID and not params) or (model in ("", None) and params == TITLE_PARAMS)
            if not ours or (model, params) == want:
                return
            now = int(time.time())
            conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'system_model.external'",
                         (json.dumps(want[0]), now))
            if "system_model.params" in rows:
                conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'system_model.params'",
                             (json.dumps(want[1]), now))
            else:
                conn.execute("INSERT INTO config (key, value, updated_at) VALUES ('system_model.params', ?, ?)",
                             (json.dumps(want[1]), now))
            conn.commit()
    except (sqlite3.Error, ValueError) as exc:
        log(f"[launcher] Could not check the title settings: {exc}")


# ---------------------------------------------------------------------------
# Processes
# ---------------------------------------------------------------------------
OOM_MARKERS = ("out of memory", "failed to allocate", "unable to allocate", "cudamalloc failed")


def port_is_free(port, host="127.0.0.1"):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            # Fails when any program listens there, whatever flags it used.
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        elif os.name != "nt":
            # As the servers bind: closed connections of a previous run
            # (TIME_WAIT) do not count as "in use".
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((host, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def http_ok(port, path, timeout=3):
    try:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
        conn.request("GET", path)
        response = conn.getresponse()
        response.read()
        conn.close()
        return response.status == 200
    except (OSError, http.client.HTTPException):
        return False


def wait_until_ready(port, child, path, stop=None, timeout=None):
    """True once GET path answers 200 (llama-server answers 503 while loading)."""
    deadline = time.time() + timeout if timeout else None
    while child.poll() is None and not (stop and stop.is_set()):
        if http_ok(port, path):
            return True
        if deadline and time.time() > deadline:
            return False
        time.sleep(1)
    return False


class OutputTail:
    """Copies a child's console output to ours as it comes and keeps the end
    of it, so a failed start can be diagnosed."""

    def __init__(self, stream, keep=96 * 1024, echo=True):
        self.stream = stream
        self.keep = keep
        self.echo = echo
        self.buffer = bytearray()
        self.lock = threading.Lock()
        self.thread = threading.Thread(target=self._pump, daemon=True)
        self.thread.start()

    def _pump(self):
        out = getattr(sys.stdout, "buffer", None)
        while True:
            try:
                chunk = self.stream.read1(65536) if hasattr(self.stream, "read1") else self.stream.read(4096)
            except (OSError, ValueError):
                break
            if not chunk:
                break
            with self.lock:
                self.buffer += chunk
                if len(self.buffer) > self.keep:
                    del self.buffer[:len(self.buffer) - self.keep]
            if self.echo and out is not None:
                try:
                    out.write(chunk)
                    out.flush()
                except (OSError, ValueError):
                    pass

    def text(self):
        self.thread.join(timeout=5)
        with self.lock:
            return self.buffer.decode("utf-8", "replace")


def arg_value(args, names):
    found = (None, None)
    for i, arg in enumerate(args):
        name, eq, value = arg.partition("=")
        if name in names:
            if eq:
                found = (i, value)
            elif i + 1 < len(args):
                found = (i, args[i + 1])
    return found


def llama_fallback(args, output):
    """After llama-server stopped while loading: out of GPU memory halves the
    context (not below 16K). Returns (new args, what changed) or (None, None)."""
    if not any(marker in output.lower() for marker in OOM_MARKERS):
        return None, None
    index, value = arg_value(args, {"-c", "--ctx-size"})
    try:
        ctx = int(value)
    except (TypeError, ValueError):
        ctx = 0
    if index is None or ctx <= 16384:
        return None, None
    smaller = max(16384, (ctx // 2) // 4096 * 4096)
    new = list(args)
    if "=" in new[index]:
        new[index] = f"{new[index].split('=', 1)[0]}={smaller}"
    else:
        new[index + 1] = str(smaller)
    return new, f"out of GPU memory: context {ctx:,} -> {smaller:,} tokens"


LLAMA_OWN_FLAGS = {"--host", "--port", "--api-prefix", "--api-key", "--api-key-file", "--alias", "-a"}


def filter_llama_args(args):
    """The launcher sets the address, port and model name; Open WebUI depends on them."""
    kept, skip = [], False
    for arg in args:
        if skip:
            skip = False
            continue
        name = arg.split("=", 1)[0]
        if name in LLAMA_OWN_FLAGS:
            log(f"[launcher] ignoring {name}: the launcher sets it, and Open WebUI depends on it.")
            skip = "=" not in arg
            continue
        kept.append(arg)
    return kept


# ---------------------------------------------------------------------------
# Extra models (Qwen4 Heretic v3, MedGemma 2, Gemma 4 abliterated). With any installed,
# llama-server runs as a router: it loads the model a chat asks for, one at a
# time (the last one is unloaded first), each with its own settings.
# ---------------------------------------------------------------------------
INI_UNSAFE = re.compile(r"[;#\r\n]|^\s|\s$")
OPTION = re.compile(r"^--?[A-Za-z]")
LONG_NAMES = {"-m": "--model", "-c": "--ctx-size", "-ctk": "--cache-type-k", "-ctv": "--cache-type-v",
              "-md": "--model-draft", "-fa": "--flash-attn", "-ngl": "--n-gpu-layers",
              "--gpu-layers": "--n-gpu-layers", "-np": "--parallel", "--temperature": "--temp",
              "-fitt": "--fit-target"}


def configured_extras(cfg):
    """The extra models config.json lists: [{"id", "name", "llama_args", ...}]."""
    return [e for e in cfg.get("extra_models") or []
            if isinstance(e, dict) and e.get("id") and isinstance(e.get("llama_args"), list)]


def installed_extras(cfg):
    """The listed extra models whose model file is there."""
    found = []
    for entry in configured_extras(cfg):
        model = arg_value(entry["llama_args"], {"-m", "--model"})[1]
        if model and Path(model).is_file():
            found.append(entry)
        else:
            log(f"[launcher] {entry.get('name') or entry['id']} is left out: {model or 'its model file'} is"
                " missing. INSTALL-or-change-settings.bat downloads it again.")
    return found


def ini_section(args):
    """llama-server arguments as the keys of a router preset. Returns (keys,
    rest): rest holds what an INI value cannot (a leading space, ; or #); it
    goes on the router's own command line, which counts for every model."""
    keys, rest, i = {}, [], 0
    while i < len(args):
        arg = str(args[i])
        i += 1
        if not OPTION.match(arg):
            continue
        name, eq, value = arg.partition("=")
        if not eq:
            if i < len(args) and not OPTION.match(str(args[i])):
                value = str(args[i])
                i += 1
            else:
                value = "true"
        if INI_UNSAFE.search(value):
            rest += [name, value]
            continue
        name = LONG_NAMES.get(name, name)
        keys.pop(name, None)  # the last one counts, as on a command line
        keys[name] = value
    return {k.lstrip("-"): v for k, v in keys.items()}, rest


def router_preset(cfg, qwen_args, extras, image_room_mb=None):
    """llama-server's models.ini: Qwen4 (loaded at the start) and the extra
    models. Returns (text, arguments for the router's command line)."""
    keys, rest = ini_section(qwen_args)
    keys["load-on-startup"] = "true"
    sections = [(cfg["alias"], keys)]
    for entry in extras:
        args = list(entry["llama_args"])
        if image_room_mb is not None:
            args = with_image_room(args, image_room_mb)
        extra_keys, left_out = ini_section(args)
        # What the router's own command line already has (Qwen4's) counts for
        # every model: only the rest is really left out.
        given = {(rest[i], rest[i + 1]) for i in range(0, len(rest) - 1, 2)}
        left_out = [name for name, value in zip(left_out[::2], left_out[1::2]) if (name, value) not in given]
        if left_out:
            log(f"[launcher] {entry['id']}: {' '.join(left_out)} left out (not possible in models.ini).")
        sections.append((entry["id"], extra_keys))
    lines = ["; Written by the Qwen4 launcher at every start: change config.json or run",
             "; INSTALL-or-change-settings.bat instead.", "version = 1", ""]
    for name, section in sections:
        lines.append(f"[{name}]")
        lines += [f"{key} = {value}" for key, value in section.items()]
        lines.append("")
    return "\n".join(lines), rest


def router_status(port, model_id, timeout=3):
    """The router's status of one model: {"value": "loaded", ...} or None."""
    try:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
        conn.request("GET", "/models")
        response = conn.getresponse()
        data = json.loads(response.read() or b"{}") if response.status == 200 else {}
        conn.close()
    except (OSError, http.client.HTTPException, ValueError):
        return None
    for model in data.get("data") or [] if isinstance(data, dict) else []:
        if isinstance(model, dict) and model.get("id") == model_id:
            return model.get("status") if isinstance(model.get("status"), dict) else {}
    return None


def wait_until_loaded(port, child, model_id):
    """Returns (True, None) once the router has the model loaded, or (False,
    exit code) when it failed to load or the router stopped."""
    while child.poll() is None:
        status = router_status(port, model_id)
        if status:
            if status.get("value") in ("loaded", "sleeping"):
                return True, None
            if status.get("failed"):
                return False, status.get("exit_code")
        time.sleep(1)
    return False, child.returncode


def stop_child(child, grace=20):
    if child is None or child.poll() is not None:
        return
    try:
        child.terminate()
        child.wait(timeout=grace)
    except Exception:
        try:
            child.kill()
        except Exception:
            pass


def lan_addresses():
    found = []

    def add(ip):
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            return
        if addr.version == 4 and not addr.is_loopback and not addr.is_link_local and ip not in found:
            found.append(ip)

    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("10.255.255.255", 1))  # no packet is sent; this picks the main adapter
        add(sock.getsockname()[0])
        sock.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass
    return found


def banner(cfg, images=None):
    port = cfg["webui_port"]
    bar = "  " + "=" * 66
    lines = ["", bar, "  Qwen4 + Open WebUI is ready. Open it in a browser:",
             f"  On this PC:        http://127.0.0.1:{port}"]
    if cfg.get("listen_host") not in ("127.0.0.1", "localhost"):
        ips = lan_addresses()
        if ips:
            lines.append(f"  On your network:   http://{ips[0]}:{port}   (phone, laptop, tablet...)")
            for ip in ips[1:]:
                lines.append(f"                     http://{ip}:{port}")
        lines.append(f"                     http://{socket.gethostname()}:{port}")
    email = admin_email(cfg) or cfg.get("admin_email")
    if email:
        lines.append(f"  Sign in as {email} with your password (RESET-PASSWORD.bat if forgotten).")
    lines.append(f"  API for apps on this PC, no key: http://127.0.0.1:{cfg['llama_port']}/v1")
    if configured_extras(cfg):
        names = ", ".join([cfg["alias"]] + [e["id"] for e in configured_extras(cfg)])
        lines.append(f"    (apps must name the model: {names})")
    if images:
        lines.append(f"  {images}")
    lines += ["  Keep this window open. Ctrl+C stops it.", bar, ""]
    log("\n".join(lines))


def launch(cfg, extra_args, open_browser, images=False):
    server = Path(cfg["llama_server"])
    if not server.exists():
        log(f"[launcher] {server} not found. Run INSTALL-or-change-settings.bat to download llama.cpp again.")
        return 1
    data = Path(cfg["data_dir"])
    data.mkdir(parents=True, exist_ok=True)
    host, port, lport = cfg["listen_host"], int(cfg["webui_port"]), int(cfg["llama_port"])
    for p, what in ((port, "Open WebUI"), (lport, "llama-server")):
        if not port_is_free(p, "0.0.0.0" if p == port and host not in ("127.0.0.1", "localhost") else "127.0.0.1"):
            log(f"[launcher] Port {p} ({what}) is already in use. Is Qwen4 + Open WebUI already running in")
            log("[launcher] another window? Otherwise another program uses it: pick other ports with")
            log("[launcher] INSTALL-or-change-settings.bat -Port 8090 -LlamaPort 8091.")
            return 1

    img = cfg.get("images")
    if images and not img:
        log("[launcher] Image generation is not installed. Run INSTALL-or-change-settings.bat -ImageGen")
        log("[launcher] to add it (ComfyUI with Z-Image Turbo). Starting without images.")
        images = False
    if images and not port_is_free(int(img["port"])):
        log(f"[launcher] Port {img['port']} (ComfyUI) is already in use; starting without images.")
        images = False

    env = clean_env()
    for key in ("LLAMA_ARG_HOST", "LLAMA_ARG_PORT", "LLAMA_ARG_API_PREFIX", "LLAMA_ARG_ALIAS",
                "LLAMA_ARG_MODELS_PRESET", "LLAMA_ARG_MODELS_DIR", "LLAMA_ARG_MODELS_MAX"):
        env.pop(key, None)
    base_args = list(cfg["llama_args"])
    if images:
        base_args = with_image_room(base_args, img.get("reserve_mb", 10240))
    args = base_args + filter_llama_args(extra_args)
    extras = installed_extras(cfg)
    if extras:
        # Only our models in the router's list, not ones in llama.cpp's download cache.
        env["LLAMA_CACHE"] = str(data / "llama-cache")

    sync_saved_settings(cfg)
    sync_searxng(cfg)
    sync_system_model(cfg)
    upgrade_presets(cfg)
    add_extra_presets(cfg)
    sync_picture_helpers(cfg, args)
    picture_count, lora_count = sync_image_connection(cfg, bool(images))
    log("[launcher] Starting Open WebUI (about half a minute) and loading Qwen4 on the GPU...")
    if extras:
        log(f"[launcher] Also in the model list: {', '.join(e.get('name') or e['id'] for e in extras)}."
            " Picking one loads it in place of Qwen4 (once, about half a minute).")
    webui = subprocess.Popen(webui_command(host, port), cwd=str(data), env=webui_env(cfg))
    llama = comfy = comfy_log = None
    interrupted = False
    try:
        for attempt in range(6):
            if extras:
                text, rest = router_preset(cfg, args, extras, img.get("reserve_mb", 10240) if images else None)
                preset_file = data / "llama-models.ini"
                preset_file.write_text(text, encoding="utf-8")
                command = [str(server), "--models-preset", str(preset_file), "--models-max", "1"] + rest + [
                    "--host", "127.0.0.1", "--port", str(lport)]
            else:
                command = [str(server)] + args + ["--alias", cfg["alias"], "--host", "127.0.0.1", "--port", str(lport)]
            llama = subprocess.Popen(command, cwd=str(server.parent), env=env,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            tail = OutputTail(llama.stdout)
            if extras:
                ready, code = wait_until_loaded(lport, llama, cfg["alias"])
            else:
                ready, code = wait_until_ready(lport, llama, "/health"), None
            if ready:
                break
            if webui.poll() is not None:
                log("[launcher] Open WebUI stopped while starting. The lines above say why.")
                return 1
            if extras:
                stop_child(llama, grace=10)  # the router itself keeps running
                llama.wait()
            else:
                code = llama.wait()
            output = tail.text()
            retry, why = llama_fallback(args, output)
            if retry is None:
                low = output.lower()
                log("")
                log(f"[launcher] llama-server stopped while loading the model (exit code {code}). The lines above say why.")
                if "unknown model architecture" in low:
                    log("[launcher] This llama.cpp is too old for the model: run UPDATE.bat.")
                elif any(m in low for m in OOM_MARKERS):
                    log("[launcher] Out of GPU memory: close other GPU programs (games, many browser tabs)")
                    log("[launcher] or start with a smaller context, e.g.  START.bat -c 32768")
                return 1
            log(f"[launcher] Trying again: {why}.")
            args = retry
        else:
            return 1

        images_line = None
        if images:
            # After Qwen4 has its share of the GPU, so llama.cpp's --fit sees
            # the room it must leave.
            log("[launcher] Starting ComfyUI for image generation...")
            comfy, comfy_log = start_comfyui(img, free_vram=bool(extras))
            if comfy is not None and wait_until_ready(int(img["port"]), comfy, "/system_stats", timeout=300):
                about = [img.get("label") or ""]
                if picture_count > 1:
                    about.append(f"{picture_count} picture models")
                if lora_count:
                    about.append(f"{lora_count} LoRA switch{'es' if lora_count > 1 else ''}")
                about = ", ".join(a for a in about if a)
                images_line = (f"Images: on{f' ({about})' if about else ''}. "
                               "Ask for one in any chat, e.g. \"make a picture of a flower\".")
            else:
                if comfy is not None:  # else start_comfyui said why
                    log("[launcher] ComfyUI did not start, so image generation is off. The end of its log:")
                    log(comfyui_log_tail(img))
                stop_child(comfy, grace=10)
                comfy = None
                sync_image_connection(cfg, False)  # Open WebUI reads it live: no Image switch
                images_line = "Images: ComfyUI did not start (see comfyui\\comfyui.log)."

        if not wait_until_ready(port, webui, "/health"):
            log("[launcher] Open WebUI stopped while starting. The lines above say why.")
            return 1
        banner(cfg, images_line)
        if open_browser:
            webbrowser.open(f"http://127.0.0.1:{port}/")

        watched = watch_state(cfg) if comfy is not None else None
        next_lora_check = time.monotonic() + 3
        while True:
            if comfy is not None and time.monotonic() >= next_lora_check:
                # New or deleted model or LoRA files, or a changed "on in new
                # chats": update Open WebUI without a restart.
                next_lora_check = time.monotonic() + 3
                state = watch_state(cfg)
                if state != watched:
                    sync_picture_models(cfg)
                    sync_lora_switches(cfg, True)
                    watched = watch_state(cfg)
            if llama.poll() is not None:
                log(f"[launcher] llama-server stopped (exit code {llama.returncode}); stopping Open WebUI too.")
                return llama.returncode or 1
            if webui.poll() is not None:
                log(f"[launcher] Open WebUI stopped (exit code {webui.returncode}); stopping llama-server too.")
                return webui.returncode or 1
            if comfy is not None and comfy.poll() is not None:
                log(f"[launcher] ComfyUI stopped (exit code {comfy.returncode}); images are off until the next start.")
                log(comfyui_log_tail(img))
                comfy = None
                sync_image_connection(cfg, False)
            time.sleep(0.5)
    except KeyboardInterrupt:
        interrupted = True
        log("[launcher] Stopping...")
        return 0
    finally:
        for child in (comfy, llama, webui):
            if child is None:
                continue
            if interrupted:
                # Ctrl+C reaches both servers too (same console): let them finish.
                try:
                    child.wait(timeout=15)
                except (subprocess.TimeoutExpired, KeyboardInterrupt):
                    pass
            stop_child(child, grace=10)
        if comfy_log is not None:
            comfy_log.close()


# ---------------------------------------------------------------------------
# Image generation: ComfyUI with Z-Image Turbo (optional; START.bat starts it,
# START-WITHOUT-IMAGES.bat does not)
# ---------------------------------------------------------------------------
IMAGE_CONNECTION_ID = "qwen4-comfyui"
DEFAULT_PICTURE_SIZE = "1536x1536"  # the installer's -PictureSize
IMAGE_MODEL_NAME = "Z-Image Turbo"
# The picture models the installer offers (-ImageModel). When the installer
# switches between them, the launcher updates the stored workflow to match.
IMAGE_MODEL_FILES = (
    "z_image_turbo_int8_convrot.safetensors",   # standard (Comfy-Org)
    "z_image_turbo_bf16_nsfw_v2.safetensors",   # nsfw (community fine-tune)
)


def image_workflow(img):
    """Comfy-Org's Z-Image Turbo text-to-image template (workflow_templates,
    image_z_image_turbo_int8) in ComfyUI's API format: 8 steps, cfg 1,
    res_multistep, AuraFlow shift 3, no negative prompt."""
    return {
        "28": {"class_type": "UNETLoader", "inputs": {
            "unet_name": img["unet"], "weight_dtype": img.get("weight_dtype", "default")}},
        "30": {"class_type": "CLIPLoader", "inputs": {"clip_name": img["clip"], "type": "lumina2", "device": "default"}},
        "29": {"class_type": "VAELoader", "inputs": {"vae_name": img["vae"]}},
        "11": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["28", 0], "shift": 3}},
        "27": {"class_type": "CLIPTextEncode", "inputs": {"text": "", "clip": ["30", 0]}},
        "33": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["27", 0]}},
        "13": {"class_type": "EmptySD3LatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
        "3": {"class_type": "KSampler", "inputs": {
            "seed": 0, "steps": 8, "cfg": 1, "sampler_name": "res_multistep", "scheduler": "simple", "denoise": 1,
            "model": ["11", 0], "positive": ["27", 0], "negative": ["33", 0], "latent_image": ["13", 0]}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["29", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": "qwen4", "images": ["8", 0]}},
    }


# Which workflow inputs Open WebUI fills in from each request.
IMAGE_WORKFLOW_NODES = [
    {"type": "prompt", "key": "text", "node_ids": ["27"]},
    {"type": "width", "key": "width", "node_ids": ["13"]},
    {"type": "height", "key": "height", "node_ids": ["13"]},
    {"type": "n", "key": "batch_size", "node_ids": ["13"]},
    {"type": "steps", "key": "steps", "node_ids": ["3"]},
    {"type": "seed", "key": "seed", "node_ids": ["3"]},
]


def picture_size(img):
    size = str((img or {}).get("size") or "")
    return size if re.fullmatch(r"\d{3,4}x\d{3,4}", size) else DEFAULT_PICTURE_SIZE


def image_connection(cfg):
    """The ComfyUI connection in the shape Open WebUI 0.14 stores it
    (utils/images/connections.py, normalize_image_connection)."""
    img = cfg["images"]
    return {
        "id": IMAGE_CONNECTION_ID,
        "name": "ComfyUI (this PC)",
        "type": "comfyui",
        "url": f"http://127.0.0.1:{int(img['port'])}",
        "key": "",
        "config": {
            "enable": True,
            "capabilities": {"image_generation": True, "image_edit": False},
            "model_ids": [picture_label(img["unet"], img)],
            "access_grants": PUBLIC,
            "auth_type": "none",
            "headers": {},
            "size": picture_size(img),
            "edit_size": "",
            "steps": 8,
            "api_version": "",
            "params": {},
            "endpoint_method": "",
            "workflow": json.dumps(image_workflow(img)),
            "nodes": IMAGE_WORKFLOW_NODES,
            "edit_workflow": "",
            "edit_nodes": [],
        },
    }


# Picture models. Every Z-Image model file in comfyui\models\diffusion_models
# is a picture model in Open WebUI's Image model list (the arrow next to Image
# in the chat's + menu): the one config.json names on our main connection, the
# others on a connection each, with the same workflow and their own file.
PICTURE_CONNECTION_PREFIX = "qwen4-picture-"
PICTURE_LABELS = {
    "z_image_turbo_int8_convrot.safetensors": "Z-Image Turbo",
    "z_image_turbo_bf16_nsfw_v2.safetensors": "Z-Image Turbo NSFW v2",
}
FULL_VRAM_GB = 16          # a full-size (bf16) model runs as fp8 with less VRAM kept free
_picture_info_cache = {}
_picture_skipped = set()


def picture_files(img):
    folder = Path(img["base_dir"]) / "models" / "diffusion_models"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        return sorted((p for p in folder.iterdir() if p.is_file() and p.suffix.lower() == ".safetensors"),
                      key=lambda p: p.name.casefold())
    except OSError as exc:
        log(f"[launcher] Could not read {folder}: {exc}")
        return None


def picture_model_info(path):
    """{"full": bool} for a Z-Image model file (full: mostly bf16/fp16/fp32
    weights, about 12 GB), None for any other kind of model, read from the
    safetensors header only."""
    try:
        stat = path.stat()
        key = (str(path), stat.st_size, stat.st_mtime_ns)
        if key in _picture_info_cache:
            return _picture_info_cache[key]
        with open(path, "rb") as f:
            length = struct.unpack("<Q", f.read(8))[0]
            header = json.loads(f.read(length)) if 0 < length < 64 * 1024 * 1024 else {}
    except (OSError, ValueError, struct.error):
        return None
    tensors = {k: v for k, v in header.items() if k != "__metadata__" and isinstance(v, dict)}
    caption = [v for k, v in tensors.items() if k.endswith("cap_embedder.1.weight")]
    info = None
    # Z-Image: a caption embedder from Qwen3-4B (2560) to the model width (3840).
    if caption and list(caption[0].get("shape") or [])[-2:] == [3840, 2560]:
        sizes = {"F64": 8, "F32": 4, "I32": 4, "BF16": 2, "F16": 2}
        weight = {}
        for v in tensors.values():
            count = 1
            for d in v.get("shape") or []:
                count *= int(d)
            weight[v.get("dtype")] = weight.get(v.get("dtype"), 0) + count * sizes.get(v.get("dtype"), 1)
        full = sum(n for d, n in weight.items() if d in ("BF16", "F16", "F32")) > sum(weight.values()) / 2
        info = {"full": full}
    _picture_info_cache[key] = info
    return info


def picture_label(name, img):
    if name == img.get("unet") and img.get("label"):
        return img["label"]
    return PICTURE_LABELS.get(name) or Path(name).stem


def set_unet(workflow_text, from_names, unet, weight_dtype):
    """The workflow with the UNETLoaders that load one of from_names loading
    unet instead; None if it cannot be read or has no such loader."""
    try:
        workflow = json.loads(workflow_text)
    except (TypeError, ValueError):
        return None
    found = False
    for node in workflow.values() if isinstance(workflow, dict) else []:
        inputs = node.get("inputs") if isinstance(node, dict) else None
        if node.get("class_type") == "UNETLoader" and isinstance(inputs, dict) \
                and inputs.get("unet_name") in from_names:
            inputs.update(unet_name=unet, weight_dtype=weight_dtype)
            found = True
    return json.dumps(workflow) if found else None


def sync_picture_models(cfg):
    """Our picture models in Open WebUI match the files in
    comfyui\\models\\diffusion_models. Returns how many there are."""
    img, path = cfg["images"], db_path(cfg)
    files = picture_files(img)
    if files is None or not path.exists():
        return 1
    main_label = picture_label(img["unet"], img)
    reserve_gb = int(img.get("reserve_mb", 10240)) // 1024
    wanted, labels = [], {main_label.casefold()}
    for file in files:
        if file.name == img["unet"]:
            continue
        info = picture_model_info(file)
        if info is None:
            if file.name not in _picture_skipped:
                _picture_skipped.add(file.name)
                log(f"[launcher] {file.name} is not a Z-Image model (or not a complete file), so it is"
                    " not offered as a picture model.")
            continue
        label, number = picture_label(file.name, img), 2
        while label.casefold() in labels:
            label, number = f"{picture_label(file.name, img)} ({number})", number + 1
        labels.add(label.casefold())
        slug = re.sub(r"[^a-z0-9]+", "-", file.stem.casefold()).strip("-")[:60] or "model"
        wanted.append({"id": PICTURE_CONNECTION_PREFIX + slug, "label": label, "file": file.name,
                       "weight_dtype": "fp8_e4m3fn" if info["full"] and reserve_gb < FULL_VRAM_GB else "default"})
    added, removed = [], []
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            row = conn.execute("SELECT value FROM config WHERE key = 'images.connections'").fetchone()
            connections = json_list(row[0]) if row else []
            main = next((c for c in connections if isinstance(c, dict) and c.get("id") == IMAGE_CONNECTION_ID), None)
            if main is None:
                return 1
            settings = main.setdefault("config", {})
            now = int(time.time())
            # The main model is named after what it loads: references to its old
            # name (the default picture model, presets) follow it. References to a
            # picture model follow its file, also when that is now the main one.
            old_ids = settings.get("model_ids") or []
            settings["model_ids"] = [main_label]
            main_ref = f"{IMAGE_CONNECTION_ID}:{main_label}"
            new_refs = {img["unet"]: main_ref}
            new_refs.update((e["file"], f"{e['id']}:{e['label']}") for e in wanted)
            moved = {f"{IMAGE_CONNECTION_ID}:{i}": main_ref for i in old_ids}
            existing = {c.get("id"): c for c in connections if is_picture_connection(c)}
            gone = set()
            for c in existing.values():
                file = connection_unet(c)
                for i in (c.get("config") or {}).get("model_ids") or []:
                    if file in new_refs:
                        moved[f"{c.get('id')}:{i}"] = new_refs[file]
                    else:
                        gone.add(c.get("id"))
            moved = {old: new for old, new in moved.items() if old != new}
            if moved:
                found = conn.execute("SELECT value FROM config WHERE key = 'image_generation.default_model'").fetchone()
                if found and json_value(found[0]) in moved:
                    conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'image_generation.default_model'",
                                 (json.dumps(moved[json_value(found[0])]), now))
                for model_id, meta in conn.execute("SELECT id, meta FROM model").fetchall():
                    meta = json_dict(meta)
                    if meta.get("imageModelId") in moved:
                        meta["imageModelId"] = moved[meta["imageModelId"]]
                        conn.execute("UPDATE model SET meta = ? WHERE id = ?", (json.dumps(meta), model_id))
            connections = [c for c in connections if not is_picture_connection(c)]
            for entry in wanted:
                workflow = set_unet(settings.get("workflow"), IMAGE_MODEL_FILES + (img["unet"],),
                                    entry["file"], entry["weight_dtype"])
                if workflow is None:
                    continue  # the main workflow was changed by hand: leave it at that
                saved = existing.pop(entry["id"], None)
                fresh = saved if saved is not None else copy.deepcopy(main)
                fresh.update(id=entry["id"], name=main.get("name") or "ComfyUI (this PC)", url=main.get("url"))
                fresh.setdefault("config", {}).update(
                    enable=settings.get("enable", True), model_ids=[entry["label"]], workflow=workflow,
                    nodes=copy.deepcopy(settings.get("nodes") or []))
                connections.append(fresh)
                if saved is None:
                    added.append(entry["label"])
            removed = [((c.get("config") or {}).get("model_ids") or ["?"])[0]
                       for i, c in existing.items() if i in gone]
            if existing or moved:
                # LoRA mixes made on a model that is gone or renamed: made again as needed.
                connections = [c for c in connections if not is_lora_connection(c)]
            text = json.dumps(connections)
            if row is None or text != row[0]:
                conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = 'images.connections'",
                             (text, now))
            conn.commit()
    except sqlite3.Error as exc:
        log(f"[launcher] Could not update the picture models: {exc}")
        return 1
    for label in added:
        log(f"[launcher] New picture model: {label} (Image model list in the chat's + menu; reload the page).")
    for label in removed:
        log(f"[launcher] Picture model removed: {label} (its file is gone).")
    return 1 + sum(1 for c in connections if is_picture_connection(c))


def connection_unet(connection):
    """The model file a connection's workflow loads, or None."""
    try:
        workflow = json.loads((connection.get("config") or {}).get("workflow") or "")
    except (TypeError, ValueError):
        return None
    for node in workflow.values() if isinstance(workflow, dict) else []:
        if isinstance(node, dict) and node.get("class_type") == "UNETLoader":
            return (node.get("inputs") or {}).get("unet_name")
    return None


def is_picture_connection(connection):
    return isinstance(connection, dict) and str(connection.get("id", "")).startswith(PICTURE_CONNECTION_PREFIX)


def json_value(value):
    try:
        return json.loads(value) if isinstance(value, (str, bytes)) else value
    except ValueError:
        return value


def json_list(value):
    value = json_value(value)
    return value if isinstance(value, list) else []


# LoRA switches. Every .safetensors file in comfyui\models\loras gets an on/off
# switch in the chat's + menu: a toggle filter in Open WebUI, made and removed
# by the launcher as files come and go. While a switch is on (and the Image
# switch too), the filter puts that LoRA into the picture workflow; several
# switches stack. Strength, trigger words and "on in new chats" are the
# filter's settings (Admin Panel > Functions > the gear).
LORA_FUNCTION_PREFIX = "qwen4_lora_"
LORA_FILTER_VERSION = 2
LORA_COMBO_PREFIX = "qwen4-loras-"       # made on demand by the filters
OLD_LORA_CONNECTION_PREFIX = "qwen4-lora-"  # one picture model per LoRA (first LoRA version)
OLD_LORA_LIST = "loras.txt"

LORA_FILTER_SOURCE = r'''"""
title: LoRA: __STEM__
author: Qwen4 launcher
description: Adds the LoRA __NAME__ to pictures in chats where this switch is on.
version: __VERSION__
"""
# Made by START.bat for comfyui\models\loras\__NAME__ and removed
# when that file is deleted. Changes to this code are replaced at the next start.
import copy
import hashlib
import json

from pydantic import BaseModel, Field

LORA_FILE = __NAME_REPR__
SWITCH_PREFIX = "qwen4_lora_"
MAIN_CONNECTION = "qwen4-comfyui"
PICTURE_PREFIX = "qwen4-picture-"
COMBO_PREFIX = "qwen4-loras-"
MAX_COMBOS = 12
ICON = ("data:image/svg+xml;base64,"
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIg"
        "c3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS13aWR0aD0iMS41IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1s"
        "aW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik0xMiAzIDIwIDcuNSAxMiAxMiA0IDcuNXoiLz48cGF0aCBkPSJNNCAxMmw4IDQu"
        "NSA4LTQuNSIvPjxwYXRoIGQ9Ik00IDE2LjUgMTIgMjFsOC00LjUiLz48L3N2Zz4=")


class Filter:
    class Valves(BaseModel):
        strength: float = Field(
            default=1.0, ge=-5.0, le=5.0,
            description="1.0 is as trained. Try 0.6-0.8 if it overdoes its look or spoils faces.")
        trigger_words: str = Field(
            default="",
            description="Words the LoRA needs (its download page says which). They go in front of every "
                        "picture prompt while the switch is on.")
        on_in_new_chats: bool = Field(
            default=False,
            description="Start new chats with this switch on, in every Qwen4 preset. Applied within a few "
                        "seconds while START.bat runs with pictures; then reload the page.")

    def __init__(self):
        self.valves = self.Valves()
        self.toggle = True
        self.icon = ICON

    async def inlet(self, body: dict, __metadata__: dict = None, __id__: str = None) -> dict:
        metadata = __metadata__ if isinstance(__metadata__, dict) else {}
        features = metadata.get("features")
        if not isinstance(features, dict):
            features = body.get("features")
        if not isinstance(features, dict) or not features.get("image_generation"):
            return body  # the Image switch is off in this chat
        chosen = metadata.setdefault("qwen4_loras", {})
        chosen[LORA_FILE] = {"strength": float(self.valves.strength), "trigger": self.valves.trigger_words.strip()}
        # Switches run in the order of their IDs: the last one that is on
        # builds the picture model with all of them.
        on = [i for i in metadata.get("filter_ids") or [] if isinstance(i, str) and i.startswith(SWITCH_PREFIX)]
        try:
            from open_webui.models.functions import Functions

            on = [f.id for f in await Functions.get_functions_by_ids(on) if f and f.is_active]
        except Exception:
            pass
        if __id__ and on and __id__ != max(on):
            return body
        # The picture model chosen for this chat, else the preset's, else the default.
        picked = features.get("image_generation")
        picked = picked.get("model") if isinstance(picked, dict) else None
        if not picked:
            model = metadata.get("model") if isinstance(metadata.get("model"), dict) else {}
            picked = ((model.get("info") or {}).get("meta") or {}).get("imageModelId")
        reference = await use_loras(chosen, picked)
        if reference:
            for feats in (metadata.get("features"), body.get("features")):
                if isinstance(feats, dict):
                    feats["image_generation"] = {"model": reference}
        return body


async def use_loras(chosen, picked=None):
    """The chosen picture model's ComfyUI workflow (one of ours, else the main
    one) with the chosen LoRAs, as a picture model of its own (one per model
    and set of LoRAs); returns its reference for generate_image."""
    from open_webui.models.config import Config

    connections = await Config.get("images.connections")
    if not isinstance(connections, list):
        return None
    if not picked:
        picked = await Config.get("image_generation.default_model")
    wanted = str(picked or "").split(":", 1)[0]
    if wanted != MAIN_CONNECTION and not wanted.startswith(PICTURE_PREFIX):
        wanted = MAIN_CONNECTION
    ours = {c.get("id"): c for c in connections if isinstance(c, dict)}
    main = ours.get(wanted) or ours.get(MAIN_CONNECTION)
    settings = (main or {}).get("config") or {}
    if not main or not settings.get("enable", True):
        return None
    try:
        workflow = json.loads(settings.get("workflow") or "")
    except ValueError:
        return None
    if not isinstance(workflow, dict):
        return None
    # The combo's model ID is no file name: leave the model the workflow loads.
    nodes = [dict(n) for n in settings.get("nodes") or [] if isinstance(n, dict) and n.get("type") != "model"]
    names = sorted(chosen, key=str.casefold)
    taken = set(workflow)

    def new_id():
        number = 900
        while str(number) in taken:
            number += 1
        taken.add(str(number))
        return str(number)

    loaders = [i for i, n in workflow.items() if isinstance(n, dict) and n.get("class_type") == "UNETLoader"]
    if not loaders:
        return None
    added = set()
    for loader in loaders:
        source = [loader, 0]
        for name in names:
            node_id = new_id()
            added.add(node_id)
            workflow[node_id] = {"class_type": "LoraLoaderModelOnly", "inputs": {
                "model": source, "lora_name": name, "strength_model": chosen[name]["strength"]}}
            source = [node_id, 0]
        for node_id, node in workflow.items():
            if node_id in added or not isinstance(node, dict) or not isinstance(node.get("inputs"), dict):
                continue
            for key, value in node["inputs"].items():
                if isinstance(value, list) and len(value) == 2 and str(value[0]) == str(loader) and value[1] == 0:
                    node["inputs"][key] = source
    words = ", ".join(chosen[n]["trigger"].rstrip(" ,") for n in names if chosen[n]["trigger"].rstrip(" ,"))
    if words:
        for spec in nodes:
            if spec.get("type") != "prompt":
                continue
            key, joined = spec.get("key") or "text", []
            for target in spec.get("node_ids") or []:
                node = workflow.get(str(target))
                if not isinstance(node, dict) or not isinstance(node.get("inputs"), dict):
                    continue
                node_id = new_id()
                workflow[node_id] = {"class_type": "StringConcatenate", "inputs": {
                    "string_a": words, "string_b": "", "delimiter": " " if words[-1] in ".;:!" else ", "}}
                node["inputs"][key] = [node_id, 0]
                joined.append(node_id)
            if joined:
                spec.update(key="string_b", node_ids=joined)
    combo_id = COMBO_PREFIX + hashlib.sha1("\n".join([main["id"]] + [n.casefold() for n in names]).encode()).hexdigest()[:10]
    base = (settings.get("model_ids") or ["Z-Image Turbo"])[0]
    model_id = f"{base} + LoRAs (" + " + ".join(n.rsplit(".", 1)[0] for n in names) + ")"
    combo = copy.deepcopy(main)
    combo.update(id=combo_id, name="ComfyUI with LoRA switches (this PC)")
    combo["config"].update(enable=True, model_ids=[model_id], workflow=json.dumps(workflow), nodes=nodes)
    kept = [c for c in connections if not (isinstance(c, dict) and c.get("id") == combo_id)]
    combos = [c for c in kept if isinstance(c, dict) and str(c.get("id", "")).startswith(COMBO_PREFIX)]
    for old in combos[:max(0, len(combos) - MAX_COMBOS + 1)]:
        kept.remove(old)
    await Config.upsert({"images.connections": kept + [combo]})
    return f"{combo_id}:{model_id}"
'''


def lora_filter_source(name):
    stem = Path(name).stem.replace('"', "'")
    return (LORA_FILTER_SOURCE.replace("__NAME_REPR__", repr(name)).replace("__STEM__", stem)
            .replace("__NAME__", name.replace('"', "'")).replace("__VERSION__", str(LORA_FILTER_VERSION)))


def lora_files(img):
    """The LoRA files in comfyui\\models\\loras (not in subfolders), or None."""
    folder = Path(img["base_dir"]) / "models" / "loras"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        return sorted((p for p in folder.iterdir() if p.is_file() and p.suffix.lower() == ".safetensors"),
                      key=lambda p: p.name.casefold())
    except OSError as exc:
        log(f"[launcher] Could not read {folder}: {exc}")
        return None


def read_old_lora_list(img):
    """Strength and trigger words from the loras.txt of the first LoRA version,
    to start the switches with: {file name (casefolded): valves}."""
    try:
        text = (Path(img["base_dir"]) / OLD_LORA_LIST).read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return {}
    found = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "|" not in line:
            continue
        parts = [part.strip() for part in line.split("|")]
        if "+" in parts[0] or not parts[0]:
            continue
        valves = {}
        try:
            valves["strength"] = max(-5.0, min(5.0, float(parts[1])))
        except (IndexError, ValueError):
            pass
        trigger = "|".join(parts[2:]).strip()
        if trigger:
            valves["trigger_words"] = trigger
        found[parts[0].casefold()] = valves
    return found


def json_dict(value):
    try:
        value = json.loads(value) if isinstance(value, (str, bytes)) and value else value
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def watch_state(cfg):
    """What the running launcher watches to update Open WebUI: the model and
    LoRA files, and each LoRA switch's "on in new chats" setting."""
    files = (picture_files(cfg["images"]) or []) + (lora_files(cfg["images"]) or [])
    state = [(p.name, p.stat().st_size, p.stat().st_mtime_ns) for p in files if p.exists()]
    try:
        with sqlite3.connect(str(db_path(cfg)), timeout=5) as conn:
            rows = conn.execute("SELECT id, valves FROM function WHERE id LIKE ?",
                                (LORA_FUNCTION_PREFIX + "%",)).fetchall()
        state += sorted((fid, bool(json_dict(valves).get("on_in_new_chats"))) for fid, valves in rows)
    except sqlite3.Error:
        pass
    return state


def sync_lora_switches(cfg, enabled):
    """Makes Open WebUI's LoRA switches match the files in comfyui\\models\\loras
    (enabled: START.bat), or hides them all (START-WITHOUT-IMAGES.bat). Returns
    how many switches are shown."""
    path, img = db_path(cfg), cfg.get("images")
    if not img or not path.exists():
        return 0
    files = lora_files(img) if enabled else []
    if files is None:
        return 0
    old_list = read_old_lora_list(img) if enabled else {}
    presets_ids = [cfg["alias"], "qwen4-precise", "qwen4-quick", NO_THINKING_ID, ROLEPLAY_ID]
    now = int(time.time())
    added, removed, start_on, start_off, presets_changed, active_count = [], [], set(), set(), False, 0
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            existing = {}
            for fid, name, meta, valves, content, active in conn.execute(
                    "SELECT id, name, meta, valves, content, is_active FROM function WHERE id LIKE ?",
                    (LORA_FUNCTION_PREFIX + "%",)):
                meta = json_dict(meta)
                if meta.get("qwen4_lora_file"):
                    existing[meta["qwen4_lora_file"].casefold()] = {
                        "id": fid, "name": name, "meta": meta, "valves": json_dict(valves),
                        "content": content, "active": bool(active)}
            taken = {row[0] for row in conn.execute("SELECT id FROM function")}
            admin = conn.execute("SELECT id FROM user WHERE role = 'admin' ORDER BY created_at LIMIT 1").fetchone()
            kept = set()
            for file in files:
                key = file.name.casefold()
                source = lora_filter_source(file.name)
                title = f"LoRA: {file.stem}"
                description = f"Adds {file.name} to pictures in chats where this switch is on."
                manifest = {"title": title, "author": "Qwen4 launcher", "description": description,
                            "version": str(LORA_FILTER_VERSION)}
                row = existing.get(key)
                if row is None:
                    if admin is None:
                        continue
                    slug = re.sub(r"[^a-z0-9]+", "_", file.stem.casefold()).strip("_")[:40] or "lora"
                    fid, number = LORA_FUNCTION_PREFIX + slug, 2
                    while fid in taken:
                        fid, number = f"{LORA_FUNCTION_PREFIX}{slug}_{number}", number + 1
                    taken.add(fid)
                    meta = {"description": description, "manifest": manifest, "toggle": True,
                            "qwen4_lora_file": file.name, "qwen4_start_on": False}
                    valves = old_list.get(key, {})
                    conn.execute(
                        "INSERT INTO function (id, user_id, name, type, content, meta, valves, is_active, is_global,"
                        " updated_at, created_at, version_id) VALUES (?, ?, ?, 'filter', ?, ?, ?, 1, 1, ?, ?, NULL)",
                        (fid, admin[0], title, source, json.dumps(meta), json.dumps(valves), now, now))
                    row = {"id": fid, "meta": meta, "valves": valves}
                    added.append(file.name)
                    active = True
                else:
                    # Turned off under Settings > Functions: stays off. Hidden by
                    # Pictures on again: back on.
                    active = row["active"] or bool(row["meta"].get("qwen4_hidden"))
                    meta = {**row["meta"], "description": description, "manifest": manifest, "toggle": True,
                            "qwen4_lora_file": file.name}
                    meta.pop("qwen4_hidden", None)
                    if (row["content"] != source or active != row["active"] or row["name"] != title
                            or meta != row["meta"]):
                        conn.execute("UPDATE function SET name = ?, content = ?, meta = ?, is_active = ?,"
                                     " is_global = 1, updated_at = ? WHERE id = ?",
                                     (title, source, json.dumps(meta), int(active), now, row["id"]))
                    row["meta"] = meta
                kept.add(key)
                active_count += bool(active)
                # "On in new chats": put into, or take out of, the presets'
                # Default Filters when the setting changes.
                want = bool(row["valves"].get("on_in_new_chats"))
                if want != bool(row["meta"].get("qwen4_start_on")):
                    (start_on if want else start_off).add(row["id"])
                    row["meta"]["qwen4_start_on"] = want
                    conn.execute("UPDATE function SET meta = ? WHERE id = ?", (json.dumps(row["meta"]), row["id"]))
            for key, row in existing.items():
                if key in kept:
                    continue
                if enabled:  # its file is gone
                    conn.execute("DELETE FROM function WHERE id = ?", (row["id"],))
                    conn.execute("DELETE FROM function_history WHERE function_id = ?", (row["id"],))
                    start_off.add(row["id"])
                    removed.append(row["meta"]["qwen4_lora_file"])
                elif row["active"]:  # START-WITHOUT-IMAGES.bat: no pictures, so no switches
                    row["meta"]["qwen4_hidden"] = True
                    conn.execute("UPDATE function SET is_active = 0, meta = ?, updated_at = ? WHERE id = ?",
                                 (json.dumps(row["meta"]), now, row["id"]))
            if start_on or start_off:
                for model_id in presets_ids:
                    found = conn.execute("SELECT meta FROM model WHERE id = ?", (model_id,)).fetchone()
                    if not found:
                        continue
                    meta = json_dict(found[0])
                    ids = [i for i in meta.get("defaultFilterIds") or [] if isinstance(i, str)]
                    new = [i for i in ids if i not in start_off] + sorted(i for i in start_on if i not in ids)
                    if new != ids:
                        meta["defaultFilterIds"] = new
                        conn.execute("UPDATE model SET meta = ?, updated_at = ? WHERE id = ?",
                                     (json.dumps(meta), now, model_id))
                        presets_changed = True
            conn.commit()
    except sqlite3.Error as exc:
        log(f"[launcher] Could not update the LoRA switches: {exc}")
        return 0
    for name in added:
        log(f"[launcher] New LoRA switch: {name} (in the chat's + menu; reload the page).")
    for name in removed:
        log(f"[launcher] LoRA switch removed: {name} (its file is gone).")
    if presets_changed:
        log("[launcher] Updated which LoRA switches are on in new chats (reload the page).")
    old = Path(img["base_dir"]) / OLD_LORA_LIST
    if enabled and old.exists() and len(kept) == len(files):
        try:
            old.replace(old.with_name(OLD_LORA_LIST + ".old"))
            log("[launcher] loras.txt is no longer used: its strengths and trigger words are now each LoRA's"
                " settings in Open WebUI (Admin Panel > Functions > the gear). Renamed it loras.txt.old.")
        except OSError:
            pass
    return active_count


def switch_picture_model(workflow_text, img):
    """The stored workflow with its UNETLoader set to config.json's picture
    model, or None when nothing changes. Only loaders of the installer's own
    models are touched, so a model you picked yourself stays."""
    try:
        workflow = json.loads(workflow_text)
    except (TypeError, ValueError):
        return None
    if not isinstance(workflow, dict):
        return None
    want = {"unet_name": img["unet"], "weight_dtype": img.get("weight_dtype", "default")}
    changed = False
    for node in workflow.values():
        if not isinstance(node, dict) or node.get("class_type") != "UNETLoader":
            continue
        inputs = node.get("inputs")
        if not isinstance(inputs, dict) or inputs.get("unet_name") not in IMAGE_MODEL_FILES + (img["unet"],):
            continue
        for key, value in want.items():
            if inputs.get(key) != value:
                inputs[key] = value
                changed = True
    return json.dumps(workflow) if changed else None


def sync_image_connection(cfg, enabled):
    """Turns our ComfyUI connection in Open WebUI on (START.bat) or off
    (START-WITHOUT-IMAGES.bat), adding it the first time. Other image connections and
    your own changes to this one (size, steps, workflow) are left alone, except
    that a workflow loading one of the installer's picture models is switched
    to the one config.json names. Also syncs the other picture models and the
    LoRA switches; returns (picture models, LoRA switches) offered."""
    path = db_path(cfg)
    if not path.exists():
        return 0, 0
    size_marker = Path(cfg["data_dir"]) / "qwen4-picture-size.txt"
    try:
        size_seen = size_marker.read_text(encoding="ascii").strip() or None
    except (OSError, ValueError):
        size_seen = None
    size_applied = None
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            def get(key):
                row = conn.execute("SELECT value FROM config WHERE key = ?", (key,)).fetchone()
                if not row:
                    return None
                try:
                    return json.loads(row[0]) if isinstance(row[0], (str, bytes)) else row[0]
                except ValueError:
                    return None

            def put(key, value):
                text, now = json.dumps(value), int(time.time())
                if conn.execute("UPDATE config SET value = ?, updated_at = ? WHERE key = ?",
                                (text, now, key)).rowcount == 0:
                    conn.execute("INSERT INTO config (key, value, updated_at) VALUES (?, ?, ?)", (key, text, now))

            connections = get("images.connections")
            if not isinstance(connections, list):
                connections = []
            ours = next((c for c in connections if isinstance(c, dict) and c.get("id") == IMAGE_CONNECTION_ID), None)
            if enabled:
                want = picture_size(cfg["images"])
                if ours is None:
                    connections.append(image_connection(cfg))
                    size_applied = want
                else:
                    # The picture size: the installer's (-PictureSize), once; a size you
                    # set in Open WebUI afterwards is kept.
                    current = (ours.get("config") or {}).get("size")
                    if (size_seen is None and current in (None, "", "1024x1024")) or \
                            (size_seen is not None and size_seen != want and current != want):
                        for c in connections:
                            if c is ours or is_picture_connection(c):
                                c.setdefault("config", {})["size"] = want
                        log(f"[launcher] Pictures are now made at {want} pixels"
                            " (INSTALL-or-change-settings.bat -PictureSize 2048x2048 changes it).")
                    size_applied = want
                    ours["url"] = image_connection(cfg)["url"]
                    ours.setdefault("config", {})["enable"] = True
                    workflow = switch_picture_model(ours["config"].get("workflow"), cfg["images"])
                    if workflow is not None:
                        ours["config"]["workflow"] = workflow
                        log(f"[launcher] Pictures now use {cfg['images'].get('label') or cfg['images']['unet']}.")
                # The LoRA switches make their picture models as needed: start clean.
                connections = [c for c in connections if not is_lora_connection(c)]
                put("images.connections", connections)
                put("image_generation.enable", True)
                if not get("image_generation.default_model"):
                    put("image_generation.default_model",
                        f"{IMAGE_CONNECTION_ID}:{picture_label(cfg['images']['unet'], cfg['images'])}")
            else:
                lora_models = [c for c in connections if is_lora_connection(c)]
                mine = [c for c in connections if c is ours or is_picture_connection(c)]
                if lora_models or any((c.get("config") or {}).get("enable", True) for c in mine):
                    connections = [c for c in connections if not is_lora_connection(c)]
                    for c in mine:
                        c.setdefault("config", {})["enable"] = False
                    put("images.connections", connections)
                    if not any((c.get("config") or {}).get("enable", True) for c in connections
                               if isinstance(c, dict) and not any(c is m for m in mine)):
                        put("image_generation.enable", False)
            conn.commit()
        if size_applied and size_applied != size_seen:
            try:
                size_marker.write_text(size_applied, encoding="ascii")
            except OSError:
                pass
    except sqlite3.Error as exc:
        log(f"[launcher] Could not update Open WebUI's image settings: {exc}")
    pictures = sync_picture_models(cfg) if enabled else 0
    return pictures, sync_lora_switches(cfg, enabled)


def is_lora_connection(connection):
    """The picture models made for LoRAs: by the switches, or by the first LoRA version."""
    return isinstance(connection, dict) and str(connection.get("id", "")).startswith(
        (LORA_COMBO_PREFIX, OLD_LORA_CONNECTION_PREFIX))


# ---------------------------------------------------------------------------
# Pictures in chats. Open WebUI puts every picture of a chat, at full size,
# into every request, and llama-server refuses requests over 100 MB (HTTP
# 413). The filter below sends pictures unchanged while a request fits. Only
# when one would not, it goes through the oldest pictures: first scaled to the
# size Qwen4 reads anyway (llama.cpp scales every picture to at most
# --image-max-tokens) and saved as a high-quality JPEG, then at lower JPEG
# quality, and as a last resort the oldest are left out, so the request is
# never refused. It also keeps archives out of Open WebUI's document search.

PICTURES_FILTER_ID = "qwen4_pictures"
PICTURES_FILTER_VERSION = 5
PICTURES_FILTER_TITLE = "Pictures and archives for Qwen4"
PICTURES_FILTER_SOURCE = r'''"""
title: Pictures and archives for Qwen4
author: Qwen4 launcher
description: Keeps chats with many pictures working (llama-server refuses requests over 100 MB) and hands archives to the archive tool.
version: __VERSION__
"""
# Made by the Qwen4 launcher. Changes to this code are replaced at the next
# start; the settings (the gear) are kept.
import asyncio
import base64
import hashlib
import html
import io
import json
import math
import re
import threading
from collections import OrderedDict

from pydantic import BaseModel, Field

ARCHIVE_ENDINGS = (".zip", ".cbz", ".rar", ".cbr", ".7z", ".cb7", ".tar", ".cbt", ".tgz", ".tar.gz", ".tbz",
                   ".tbz2", ".tar.bz2", ".txz", ".tar.xz", ".tzst", ".tar.zst")
LEFT_OUT = "[An earlier picture was left out here to keep the chat within the model's limits.]"
# Each model llama-server runs (Qwen4 first): its memory for a chat in tokens
# (-c, --parallel), tokens per picture (--image-min/max-tokens), pixels per
# token, and the size it reads pictures at, in megapixels.
MODELS = __MODELS__
DEFAULT_MODEL = next(iter(MODELS))
TOOL_ID, TOOL_FUNCTION = "__TOOL_ID__", "__TOOL_FUNCTION__"
IMAGE_SEARCH_ID = "__IMAGE_SEARCH_ID__"
HANDED = ("[{n} pictures are attached to this message: more than the model can look at in one go. To do what the"
          " user asks with them, call the {tool} tool with the user's instruction and source \"attached"
          " pictures\"; it reads every picture one at a time. To put a translation onto the pictures themselves,"
          " call put_translation_on_pictures with source \"attached pictures\".]")
PASSED = ("[{n} pictures were attached here: more than the model can look at in one go. The {tool} tool (source"
          " \"attached pictures\") reads them one at a time.]")
TOO_MANY = ("[{n} more pictures were attached here but left out: more than the model can look at in one go. Tell the"
            " user that the \"Pictures in archives and folders\" tool (under +) reads any number of pictures"
            " one at a time.]")
EARLIER_OUT = "[{n} pictures were attached here; they are left out now to keep the chat within the model's memory.]"
REMOVED = {"type": "text", "text": ""}


def file_name(item):
    inner = item.get("file") if isinstance(item.get("file"), dict) else {}
    return str(item.get("name") or inner.get("filename") or (inner.get("meta") or {}).get("name") or "")


def picture_names(message):
    """The file names of a message's pictures: from its file list, or from the
    <attached_files> list Open WebUI adds to its text."""
    names = []
    for item in message.get("files") or [] if isinstance(message, dict) else []:
        if isinstance(item, dict) and (str(item.get("content_type") or "").startswith("image/")
                                       or item.get("type") == "image"):
            names.append(file_name(item) or str(item.get("url") or "").rsplit("/", 1)[-1])
    if names:
        return names
    content = message.get("content") if isinstance(message, dict) else None
    for part in content if isinstance(content, list) else []:
        if isinstance(part, dict) and part.get("type") == "text":
            for tag in re.findall(r"<file\b[^>]*>", part.get("text") or ""):
                kind = re.search(r'content_type="([^"]*)"', tag)
                name = re.search(r'name="([^"]*)"', tag)
                if kind and kind.group(1).startswith("image/") and name:
                    names.append(html.unescape(name.group(1)))
    return names


class Filter:
    class Valves(BaseModel):
        priority: int = Field(default=100, description="Runs after other filters.")
        request_limit_mb: float = Field(
            default=95.0, ge=10.0, le=100.0,
            description="llama-server refuses requests over 100 MB. Pictures are sent unchanged while a request"
                        " stays under this; above it, the oldest are made smaller (and left out if nothing else"
                        " helps).")
        read_megapixels: float = Field(
            default=__READ_MP__, ge=0.3, le=50.0,
            description="The size Qwen4 reads each picture at (llama.cpp scales pictures to this anyway)."
                        " Pictures are only ever scaled down to this, and only to stay under the limit."
                        " Other models use their own size.")
        upright_photos: bool = Field(
            default=True,
            description="Turn photos the phone saved sideways (an EXIF rotation tag) upright, at full size."
                        " llama.cpp ignores the tag, so the model would see them sideways.")
        answer_room: int = Field(
            default=20000, ge=1000, le=200000,
            description="Tokens of the model's memory kept free for thinking and the answer. Pictures past the rest"
                        " are left out, oldest first; a message with more than fit goes to the archive tool.")
        keep_pictures: int = Field(
            default=0, ge=0, le=10000,
            description="0 sends every picture of the chat. A number sends only that many of the most recent"
                        " (older ones go in steps of half that number); the answers about older ones stay.")

    def __init__(self):
        self.valves = self.Valves()
        self._cache = OrderedDict()
        self._cache_chars = 0
        self._lock = threading.Lock()

    def _remember(self, key, value):
        """Converted pictures and picture sizes, up to about 500 MB."""
        with self._lock:
            old = self._cache.pop(key, None)
            self._cache_chars -= len(old) if isinstance(old, str) else 0
            self._cache[key] = value
            self._cache_chars += len(value) if isinstance(value, str) else 0
            while len(self._cache) > 1 and (self._cache_chars > 500_000_000 or len(self._cache) > 20000):
                _, gone = self._cache.popitem(last=False)
                self._cache_chars -= len(gone) if isinstance(gone, str) else 0

    async def inlet(self, body: dict, __metadata__: dict = None, __model__: dict = None) -> dict:
        self._move_archives(body, __metadata__)
        self._web_only_tools(body)
        return await asyncio.to_thread(self._apply, body, __metadata__, __model__)

    async def request(self, body: dict, __metadata__: dict = None, __model__: dict = None) -> dict:
        # Every call to the model, also the ones after a tool call.
        return await asyncio.to_thread(self._apply, body, __metadata__, __model__)

    def _limits(self, body, model):
        """The limits of the model the chat uses (a preset counts as its base model)."""
        ids = []
        if isinstance(model, dict):
            info = model.get("info") if isinstance(model.get("info"), dict) else {}
            ids += [info.get("base_model_id"), model.get("id")]
        ids.append(body.get("model"))
        found = next((i for i in ids if isinstance(i, str) and i in MODELS), DEFAULT_MODEL)
        limits = dict(MODELS[found])
        if found == DEFAULT_MODEL:
            limits["read_mp"] = float(self.valves.read_megapixels)
        return limits

    @staticmethod
    def _web_only_tools(body):
        """Image search goes to the web, so like Open WebUI's own web tools it
        is offered only while Web Search is switched on in the chat."""
        features = body.get("features") if isinstance(body.get("features"), dict) else {}
        tools = body.get("tool_ids")
        if isinstance(tools, list) and IMAGE_SEARCH_ID in tools and not features.get("web_search"):
            tools[:] = [t for t in tools if t != IMAGE_SEARCH_ID]

    def _move_archives(self, body, metadata):
        """Archives are not documents: Open WebUI would search their bytes as
        text. The archive tool finds them in metadata["qwen4_archives"]."""
        if not isinstance(metadata, dict):
            return
        archives = list(metadata.get("qwen4_archives") or [])
        for holder in (metadata, body):
            files = holder.get("files")
            if not isinstance(files, list):
                continue
            keep = []
            for item in files:
                if isinstance(item, dict) and file_name(item).casefold().endswith(ARCHIVE_ENDINGS):
                    if all(file_name(a) != file_name(item) or a.get("id") != item.get("id") for a in archives):
                        archives.append(item)
                else:
                    keep.append(item)
            holder["files"] = keep
        if archives:
            metadata["qwen4_archives"] = archives

    def _apply(self, body, metadata=None, model=None):
        limits = self._limits(body, model)
        messages = body.get("messages") or []
        self._name_pictures(messages, metadata)
        parts = []  # (message number, content, index)
        for m, message in enumerate(messages):
            content = message.get("content") if isinstance(message, dict) else None
            if isinstance(content, list):
                for i, part in enumerate(content):
                    if isinstance(part, dict) and part.get("type") in ("image_url", "input_image"):
                        parts.append((m, content, i))
        if not parts:
            return body
        keep = int(self.valves.keep_pictures)
        drop = 0
        if keep and len(parts) > keep:
            step = max(1, keep // 2)  # in steps, so llama.cpp can reuse the start of the chat for a while
            drop = ((len(parts) - keep - 1) // step + 1) * step
        for _, content, i in parts[:drop]:
            content[i] = {"type": "text", "text": LEFT_OUT}
        parts = self._fit_memory(body, messages, parts[drop:], metadata, limits)
        if self.valves.upright_photos:
            for content, i in parts:
                self._set(content, i, self._convert(self._url(content[i]), "upright", limits["read_mp"]))
        sizes = [len(self._url(content[i]) or "") for content, i in parts]
        rest = len(json.dumps(messages, default=str)) - sum(sizes)
        limit = int(float(self.valves.request_limit_mb) * 1_000_000) - 300_000  # tools and settings
        total = before = rest + sum(sizes)
        if total > limit:
            done = {"made smaller without visible change": 0, "sent at lower JPEG quality": 0, "left out": 0}
            # Oldest first: 1) the size the model reads anyway, as a high-quality JPEG,
            # 2) the same at lower JPEG quality, 3) as a last resort, leave the oldest out.
            for mode, label in (("read", "made smaller without visible change"),
                                ("squeeze", "sent at lower JPEG quality")):
                for content, i in parts:
                    if total <= limit:
                        break
                    url = self._url(content[i])
                    small = self._convert(url, mode, limits["read_mp"])
                    if url and small and len(small) < len(url):
                        total -= len(url) - len(small)
                        self._set(content, i, small)
                        done[label] += 1
            for content, i in parts:
                if total <= limit:
                    break
                if content[i].get("type") == "text":
                    continue
                total -= len(self._url(content[i]) or "") - len(LEFT_OUT)
                content[i] = {"type": "text", "text": LEFT_OUT}
                done["left out"] += 1
            what = ", ".join(f"{n} {label}" for label, n in done.items() if n)
            print(f"[qwen4 pictures] {len(parts)} pictures made the request {before / 1e6:.0f} MB (limit"
                  f" {limit / 1e6:.0f} MB): {what or 'nothing could be made smaller'}; now {total / 1e6:.0f} MB.")
        self._tidy(messages)
        return body

    def _fit_memory(self, body, messages, parts, metadata, limits):
        """Keeps the pictures within the model's memory (its context). A message with
        more pictures than fit at all goes to the archive tool, which reads them
        one at a time; otherwise the oldest pictures of earlier messages are left
        out. Returns the pictures still sent, as (content, index)."""
        last_user = max((m for m, msg in enumerate(messages) if isinstance(msg, dict) and msg.get("role") == "user"),
                        default=-1)
        answered = any(isinstance(msg, dict) and msg.get("role") in ("assistant", "tool")
                       for msg in messages[last_user + 1:])
        tool_ids = body.get("tool_ids") or (metadata or {}).get("tool_ids") or []
        tool_on = TOOL_ID in tool_ids
        cost = {}
        chars = 0
        for m, content, i in parts:
            url = self._url(content[i]) or ""
            chars += len(url)
            cost[(id(content), i)] = self._tokens(url, limits)
        text_tokens = max(0, len(json.dumps(messages, default=str)) - chars) // 3
        budget = int(limits["context"]) - int(self.valves.answer_room) - text_tokens
        groups = {}
        for part in parts:
            groups.setdefault(part[0], []).append(part)
        kept, handed, cut = [], 0, 0
        for m, group in groups.items():
            need = sum(cost[(id(c), i)] for _, c, i in group)
            if need <= budget or messages[m].get("role") != "user":
                kept += group
                continue
            if metadata is not None:  # the latest such message wins
                names = picture_names(messages[m])
                if len(names) != len(group):
                    names = [""] * len(group)
                metadata["qwen4_pictures"] = [{"name": name, "url": self._url(c[i])}
                                              for name, (_, c, i) in zip(names, group)]
            if tool_on:
                note = (HANDED if m == last_user and not answered else PASSED).format(n=len(group), tool=TOOL_FUNCTION)
                first = 0
                handed += len(group)
            elif m == last_user:
                room, first = budget, 0
                for _, c, i in group:
                    if cost[(id(c), i)] > room:
                        break
                    room -= cost[(id(c), i)]
                    first += 1
                kept += group[:first]
                note = TOO_MANY.format(n=len(group) - first)
                cut += len(group) - first
            else:
                note, first = EARLIER_OUT.format(n=len(group)), 0
                cut += len(group)
            for n, (_, c, i) in enumerate(group[first:]):
                c[i] = {"type": "text", "text": note} if n == 0 else REMOVED
        total = sum(cost[(id(c), i)] for _, c, i in kept)
        order = [p for p in kept if p[0] != last_user] + [p for p in kept if p[0] == last_user]
        out = set()
        for m, c, i in order:
            if total <= budget:
                break
            c[i] = {"type": "text", "text": LEFT_OUT}
            total -= cost[(id(c), i)]
            out.add((id(c), i))
        if handed or cut or out:
            what = [f"{handed} passed to the archive tool" if handed else "",
                    f"{cut} left out (switch on the archive tool to read them all)" if cut else "",
                    f"{len(out)} of the oldest left out" if out else ""]
            print(f"[qwen4 pictures] {len(parts)} pictures need about {sum(cost.values())} tokens and"
                  f" {max(budget, 0)} fit in the model's memory: {', '.join(w for w in what if w)}.")
        return [(c, i) for _, c, i in kept if (id(c), i) not in out]

    @staticmethod
    def _name_pictures(messages, metadata):
        """Open WebUI lists the attached files in the message after the inlet:
        the pictures handed to the tool get their file names from it."""
        pictures = (metadata or {}).get("qwen4_pictures")
        if not pictures or any(p.get("name") for p in pictures):
            return
        for message in reversed(messages):
            content = message.get("content") if isinstance(message, dict) else None
            if isinstance(content, list) and any(
                    isinstance(p, dict) and re.match(r"\[\d+ pictures (are attached to this message|were attached here):",
                                                     str(p.get("text") or "")) for p in content):
                names = picture_names(message)
                if len(names) == len(pictures):
                    for picture, name in zip(pictures, names):
                        picture["name"] = name
                return

    def _tokens(self, url, limits):
        """About how many tokens llama.cpp turns this picture into."""
        size = self._size(url)
        low, high = int(limits["min"]), int(limits["max"])
        if not size:
            return high + 2
        return int(min(max(size[0] * size[1] / float(limits["pixels"]), low), high)) + 2

    def _size(self, url):
        if not url or not url.startswith("data:") or ";base64," not in url[:200]:
            return None
        key = (hashlib.sha1(url.encode()).hexdigest(), "size")
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key]
        size = None
        try:
            from PIL import Image

            data = url.split(",", 1)[1]
            for chunk in (data[:400_000], data):  # the start is enough for most pictures
                try:
                    raw = base64.b64decode(chunk[: len(chunk) // 4 * 4])
                    with self._lock:
                        saved, Image.MAX_IMAGE_PIXELS = Image.MAX_IMAGE_PIXELS, None
                        try:
                            size = Image.open(io.BytesIO(raw)).size
                        finally:
                            Image.MAX_IMAGE_PIXELS = saved
                    break
                except Exception:
                    continue
        except Exception:
            size = None
        self._remember(key, size)
        return size

    @staticmethod
    def _tidy(messages):
        """Takes out the emptied places, and repeats of the same note."""
        for message in messages:
            content = message.get("content") if isinstance(message, dict) else None
            if not isinstance(content, list):
                continue
            tidy = []
            for part in content:
                if part is REMOVED:
                    continue
                if tidy and isinstance(part, dict) and part.get("text") == LEFT_OUT and tidy[-1] == part:
                    continue
                tidy.append(part)
            if len(tidy) != len(content):
                content[:] = tidy

    @staticmethod
    def _url(part):
        value = part.get("image_url")
        url = value.get("url") if isinstance(value, dict) else value
        return url if isinstance(url, str) else None

    @staticmethod
    def _set(content, i, url):
        if url is None:
            return
        part = content[i]
        value = part.get("image_url")
        if (value.get("url") if isinstance(value, dict) else value) != url:
            content[i] = {**part, "image_url": {**value, "url": url} if isinstance(value, dict) else url}

    def _convert(self, url, mode, read_mp):
        """mode: "upright" turns sideways photos upright at full size; "read"
        scales to read_mp, the size the model reads (as JPEG); "squeeze" does
        that at lower quality."""
        if not url or not url.startswith("data:") or ";base64," not in url[:200]:
            return url
        key = (hashlib.sha1(url.encode()).hexdigest(), mode, float(read_mp))
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key] or url  # None: unchanged
        result = None
        try:
            from PIL import Image, ImageOps

            raw = base64.b64decode(url.split(",", 1)[1])
            with self._lock:  # long webtoon strips and big scans are over Pillow's usual pixel limit
                saved, Image.MAX_IMAGE_PIXELS = Image.MAX_IMAGE_PIXELS, 2_000_000_000
                try:
                    image = Image.open(io.BytesIO(raw))
                    width, height = image.size
                finally:
                    Image.MAX_IMAGE_PIXELS = saved
            sideways = image.format == "JPEG" and image.getexif().get(0x0112, 1) not in (0, 1)
            limit = int(float(read_mp) * 1_000_000)
            smaller = mode != "upright" and width * height > limit * 1.05
            # PNG, WebP and the like as a high-quality JPEG is often far smaller and looks the same.
            if sideways or smaller or mode == "squeeze" or (mode == "read" and image.format != "JPEG"):
                if smaller and image.format == "JPEG":
                    scale = math.sqrt(limit / (width * height))
                    image.draft("RGB", (int(width * scale), int(height * scale)))  # faster for big photos
                with self._lock:
                    saved, Image.MAX_IMAGE_PIXELS = Image.MAX_IMAGE_PIXELS, 2_000_000_000
                    try:
                        image.load()
                    finally:
                        Image.MAX_IMAGE_PIXELS = saved
                image = ImageOps.exif_transpose(image)
                if getattr(image, "is_animated", False):
                    image.seek(0)
                if smaller:
                    width, height = image.size
                    scale = math.sqrt(limit / (width * height))
                    image = image.resize((max(1, round(width * scale)), max(1, round(height * scale))),
                                         Image.LANCZOS)
                if image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info):
                    image = image.convert("RGBA")
                    flat = Image.new("RGB", image.size, (255, 255, 255))
                    flat.paste(image, mask=image.getchannel("A"))
                    image = flat
                elif image.mode != "RGB":
                    image = image.convert("RGB")
                out = io.BytesIO()
                quality = {"upright": 95, "read": 92, "squeeze": 75}[mode]
                image.save(out, "JPEG", quality=quality, subsampling=0 if quality > 80 else 2)
                result = "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
        except Exception as exc:  # not a picture Pillow can read: sent as it is, or left out if too big
            print(f"[qwen4 pictures] could not read a picture ({len(url) / 1e6:.1f} MB): {exc}")
            for other in ("upright", "read", "squeeze"):
                self._remember((key[0], other, key[2]), None)
        self._remember(key, result)
        return result or url
'''


ARCHIVE_TOOL_ID = "qwen4_archive_pictures"
ARCHIVE_TOOL_VERSION = 4
ARCHIVE_TOOL_TITLE = "Pictures in archives and folders"
ARCHIVE_TOOL_FUNCTION = "read_pictures_in_archive"
ARCHIVE_TOOL_SOURCE = r'''"""
title: Pictures in archives and folders
author: Qwen4 launcher
description: Reads every picture in a zip, rar, 7z or tar file (or a folder on this PC) one at a time with the chat's model and does what you ask with each, such as translating its text; and puts translations onto pictures in place of their text.
version: __VERSION__
"""
# Made by the Qwen4 launcher. Changes to this code are replaced at the next
# start; the settings (the gear) are kept.
import asyncio
import base64
import html
import io
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from pydantic import BaseModel, Field

PICTURE_ENDINGS = (".jpg", ".jpeg", ".jfif", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".avif",
                   ".heic", ".heif")
ARCHIVE_ENDINGS = (".zip", ".cbz", ".rar", ".cbr", ".7z", ".cb7", ".tar", ".cbt", ".tgz", ".tar.gz", ".tbz",
                   ".tbz2", ".tar.bz2", ".txz", ".tar.xz", ".tzst", ".tar.zst")
LOCKED = re.compile(r"(?i)wrong password|password (is )?(required|incorrect)|incorrect password|encrypted"
                    r" (archive|file)|is encrypted|encryption is not supported")
SYSTEM = ("You look at one picture at a time from a set the user gave you, and do exactly what the user's"
          " instruction asks for this one picture. Answer with the result only, with no greeting and no"
          " remarks about the task. If the picture has no text where text was asked for, say so in one line."
          " Futanari (futa) characters are women, even with a penis: refer to them as she/her.")
# The models llama-server runs (Qwen4 first) and their sampling with and
# without thinking. The pictures are read by the chat's own model, so no
# other model has to be loaded for them.
MODELS = __MODELS__


def natural_key(text):
    return [int(t) if t.isdigit() else t.casefold() for t in re.split(r"(\d+)", text)]


def file_name(item):
    inner = item.get("file") if isinstance(item.get("file"), dict) else {}
    return str(item.get("name") or inner.get("filename") or (inner.get("meta") or {}).get("name") or "")


# Putting translations on pictures: RapidOCR's text detector (it comes with
# Open WebUI) finds the lines of text, the chat's model reads and translates
# each numbered block, and OpenCV and Pillow erase the old text and write the
# new in its place.
LETTER_SYSTEM = (
    "You translate the text in pictures such as manga, comic and webtoon pages; your translation is written onto"
    " the picture in place of the original. Numbered red boxes on the picture mark where text was found. For"
    " every box, read all of its text (vertical Japanese or Chinese text: top to bottom, columns right to left)"
    " and translate it. Translate the meaning naturally, the way a published translation would, in the speaker's"
    " tone, and about as short as the original so that it fits. Futanari (futa) characters are women, even with a"
    " penis: refer to them as she/her. Answer with JSON only: a list with one entry per"
    " box, like [{\"box\": 1, \"text\": \"the original text\", \"translation\": \"the translation\"}]. Give an"
    " empty translation for a box with no real text in it (a part of the drawing), with text that is already in"
    " the language asked for, or with only punctuation{effects}.")
EFFECTS_KEPT = ", and for sound effects drawn into the art: they stay as they are"
LATIN_FONTS = ("comicbd.ttf", "arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf")
SCRIPT_FONTS = {
    "ja": ("YuGothB.ttc", "meiryob.ttc", "msgothic.ttc", "NotoSansCJK-Bold.ttc", "ipag.ttf"),
    "zh": ("msyhbd.ttc", "msyh.ttc", "simhei.ttf", "NotoSansCJK-Bold.ttc", "ipag.ttf"),
    "ko": ("malgunbd.ttf", "malgun.ttf", "NotoSansCJK-Bold.ttc"),
}
FONT_FOLDERS = [Path(os.environ.get("WINDIR") or "C:\\Windows") / "Fonts",
                Path(os.environ.get("LOCALAPPDATA") or "~").expanduser() / "Microsoft" / "Windows" / "Fonts",
                Path("/usr/share/fonts"), Path("/usr/local/share/fonts"), Path("/Library/Fonts")]
_DETECTOR = None
_DETECTOR_LOCK = threading.Lock()


def find_font(names, wanted=""):
    """A font file: the one asked for (a file name in a fonts folder, or a
    full path), else the first of names that is there."""
    for name in ([wanted.strip().strip('"')] if wanted and wanted.strip() else []) + list(names):
        path = Path(name).expanduser()
        if path.is_file():
            return str(path)
        for folder in FONT_FOLDERS:
            if (folder / name).is_file():
                return str(folder / name)
            if os.name != "nt" and folder.is_dir():
                hit = next(folder.rglob(name), None)
                if hit:
                    return str(hit)
    return None


def text_lines(rgb):
    """The lines of text in a picture, as (x0, y0, x1, y1). Tall strips
    (webtoons) are looked at in overlapping parts so the text keeps its size."""
    global _DETECTOR
    import numpy as np
    with _DETECTOR_LOCK:
        if _DETECTOR is None:
            from rapidocr import RapidOCR
            _DETECTOR = RapidOCR(params={"Global.use_cls": False, "Global.use_rec": False,
                                         "Global.log_level": "warning", "Global.max_side_len": 2400})
    h, w = rgb.shape[:2]
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    long_side, short = max(h, w), min(h, w)
    tiles = [(0, 0, w, h)]
    if long_side > 2 * short:
        size = int(short * 1.5)
        starts = list(range(0, long_side - size + 1, int(size * 0.75)))
        if starts[-1] + size < long_side:
            starts.append(long_side - size)
        tiles = [(0, s, w, s + size) if h > w else (s, 0, s + size, h) for s in starts]
    lines = []
    for x0, y0, x1, y1 in tiles:
        found = _DETECTOR(bgr[y0:y1, x0:x1], use_det=True, use_cls=False, use_rec=False)
        boxes = getattr(found, "boxes", None)
        for box in boxes if boxes is not None else []:
            box = np.asarray(box, dtype=float)
            (bx0, by0), (bx1, by1) = box.min(axis=0), box.max(axis=0)
            line = (max(0, int(bx0) + x0), max(0, int(by0) + y0), min(w, int(bx1 + 0.999) + x0),
                    min(h, int(by1 + 0.999) + y0))
            if line[2] - line[0] >= 3 and line[3] - line[1] >= 3:
                lines.append(line)
    return lines


def group_lines(lines):
    """Lines close together, with about the same size of letters, make one
    block (a speech bubble, a caption), in reading order."""
    n = len(lines)
    parent = list(range(n))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    size = [max(4, min(x1 - x0, y1 - y0)) for x0, y0, x1, y1 in lines]
    for i in range(n):
        a = lines[i]
        for j in range(i + 1, n):
            b = lines[j]
            small, big = sorted((size[i], size[j]))
            if big > 2.2 * small:
                continue
            gap = 0.75 * small
            if max(0, max(a[0], b[0]) - min(a[2], b[2])) <= gap and max(0, max(a[1], b[1]) - min(a[3], b[3])) <= gap:
                parent[root(i)] = root(j)
    groups = {}
    for i in range(n):
        groups.setdefault(root(i), []).append(i)
    blocks = []
    for members in groups.values():
        boxes = [lines[i] for i in members]
        sizes = sorted(size[i] for i in members)
        blocks.append({"rect": (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes),
                                max(b[3] for b in boxes)),
                       "lines": boxes, "size": sizes[len(sizes) // 2],
                       "tall": sum((b[3] - b[1]) > 1.3 * (b[2] - b[0]) for b in boxes) * 2 > len(boxes)})
    if blocks:  # a lone speck is rarely text
        sure = sorted(b["size"] for b in blocks if len(b["lines"]) > 1) or sorted(b["size"] for b in blocks)
        typical = sure[len(sure) // 2]
        blocks = [b for b in blocks if len(b["lines"]) > 1 or max(b["rect"][2] - b["rect"][0], b["rect"][3]
                                                                    - b["rect"][1]) >= max(14, 0.6 * typical)]
        for b in blocks:  # small and alone: written on only if the model read text there
            b["small"] = len(b["lines"]) == 1 and b["size"] < 0.7 * typical
    tall = sum(b["tall"] for b in blocks) * 2 > len(blocks)  # manga: right to left
    blocks.sort(key=lambda b: (b["rect"][1] // max(1, 3 * b["size"]), -b["rect"][2] if tall else b["rect"][0]))
    return blocks


def picture_parts(blocks, w, h, read_pixels):
    """A tall picture (a webtoon strip) goes to the model in parts, so the
    text keeps its size: [((x0, y0, x1, y1), [block numbers])]."""
    tallest = max(int(read_pixels / max(w, 1)), w)
    if h <= tallest * 1.2:
        return [((0, 0, w, h), list(range(len(blocks))))]
    groups, members, top, bottom = [], [], 0, 0
    for i in sorted(range(len(blocks)), key=lambda i: blocks[i]["rect"][1]):
        y0, y1 = blocks[i]["rect"][1], blocks[i]["rect"][3]
        if members and max(bottom, y1) - top > tallest:
            groups.append((top, bottom, members))
            members = []
        if not members:
            top, bottom = y0, y1
        members.append(i)
        bottom = max(bottom, y1)
    groups.append((top, bottom, members))
    parts = []
    for top, bottom, members in groups:
        more = max(0, tallest - (bottom - top)) // 2
        parts.append(((0, max(0, top - more), w, min(h, bottom + more)), members))
    return parts


def marked_picture(rgb, rects):
    """A copy of the picture with each block in a numbered red box."""
    from PIL import Image, ImageDraw, ImageFont
    image = Image.fromarray(rgb)
    draw = ImageDraw.Draw(image)
    w, h = image.size
    width = max(2, round(min(w, h) / 500))
    label = max(14, round(min(w, h) / 45))
    path = find_font(("arialbd.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"))
    font = ImageFont.truetype(path, label) if path else ImageFont.load_default(label)
    for n, (x0, y0, x1, y1, size) in enumerate(rects, 1):
        pad = max(3, size // 6)
        x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(w - 1, x1 + pad), min(h - 1, y1 + pad)
        draw.rectangle((x0, y0, x1, y1), outline=(230, 0, 0), width=width)
        tw = draw.textlength(str(n), font=font)
        lx = x0 - tw - 8 if x0 - tw - 8 >= 0 else x0
        ly = y0 - label - 6 if y0 - label - 6 >= 0 else y0
        draw.rectangle((lx, ly, lx + tw + 8, ly + label + 6), fill=(230, 0, 0))
        draw.text((lx + 4, ly + 3), str(n), font=font, fill=(255, 255, 255))
    return image


def parse_boxes(text):
    """{box number: (original text, translation)} from the model's answer."""
    text = re.sub(r"(?s)^.*?</think>", "", text or "").strip()
    text = re.sub(r"(?s)^```[a-zA-Z]*\s*|\s*```\s*$", "", text)
    items = None
    found = re.search(r"(?s)[\[{].*[\]}]", text)
    if found:
        try:
            items = json.loads(found.group(0))
        except ValueError:
            items = None
    if isinstance(items, dict):
        inner = next((v for v in items.values() if isinstance(v, list)), None)
        items = inner if inner is not None else [
            {"box": k, **(v if isinstance(v, dict) else {"translation": v})} for k, v in items.items()]
    if not isinstance(items, list):
        items = []
        for piece in re.finditer(r"\{[^{}]*\}", text):
            try:
                items.append(json.loads(piece.group(0)))
            except ValueError:
                pass
    result = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        number = re.search(r"\d+", str(item.get("box", item.get("id", item.get("number", "")))))
        if number:
            result[int(number.group(0))] = (str(item.get("text") or item.get("original") or "").strip(),
                                            str(item.get("translation") or "").strip())
    if not result:
        for line in re.finditer(r"(?m)^\s*(?:box\s*)?#?(\d+)\s*[.:)\-]\s*(.+?)\s*$", text):
            result[int(line.group(1))] = ("", line.group(2))
    return result


def color_distance(pixels, color):
    import numpy as np
    return np.abs(pixels.astype(np.int16) - np.asarray(color, dtype=np.int16)).max(axis=-1)


def erase_text(rgb, block):
    """Takes the block's text out of the picture (in place): on a plain
    background (a speech bubble, a caption box) it is painted over with that
    colour; on a drawing it is filled in from the drawing around it. Returns
    how to write the translation there, or None."""
    import cv2
    import numpy as np
    h, w = rgb.shape[:2]
    x0, y0, x1, y1 = block["rect"]
    size = block["size"]
    near = max(2, int(size * 0.15))
    close = rgb[max(0, y0 - near):min(h, y1 + near), max(0, x0 - near):min(w, x1 + near)]
    ring = np.concatenate([close[0], close[-1], close[:, 0], close[:, -1]])
    background = np.median(ring, axis=0)
    plain = (color_distance(ring, background) <= 24).mean() >= 0.95
    m = max(3, int(size * 0.3))
    rx0, ry0, rx1, ry1 = max(0, x0 - m), max(0, y0 - m), min(w, x1 + m), min(h, y1 + m)
    region = rgb[ry0:ry1, rx0:rx1]
    lines = np.zeros(region.shape[:2], np.uint8)
    for lx0, ly0, lx1, ly1 in block["lines"]:
        lines[max(0, ly0 - ry0):max(0, ly1 - ry0), max(0, lx0 - rx0):max(0, lx1 - rx0)] = 1
    if plain:
        differs = (color_distance(region, background) > 40).astype(np.uint8)
        count, labels, stats, _ = cv2.connectedComponentsWithStats(differs, connectivity=8)
        keep = np.zeros(count, bool)
        for k in range(1, count):
            sx, sy, sw, sh, _ = stats[k]
            # The bubble's outline comes in from the edge; the text and its
            # punctuation are inside, or part of a line that was found.
            edge = sx == 0 or sy == 0 or sx + sw >= region.shape[1] or sy + sh >= region.shape[0]
            keep[k] = not edge or bool(lines[labels == k].any())
        mask = keep[labels].astype(np.uint8)
    else:
        grey = cv2.cvtColor(np.ascontiguousarray(region), cv2.COLOR_RGB2GRAY)
        smooth = cv2.medianBlur(grey, min(255, max(3, (size // 2) | 1)))
        mask = ((cv2.absdiff(grey, smooth) > 28) & (lines > 0)).astype(np.uint8)
    if not mask.any():
        return None
    grow = max(1, size // 10)
    wide = cv2.dilate(mask, np.ones((2 * grow + 1, 2 * grow + 1), np.uint8)).astype(bool)
    if plain:
        core = region[mask.astype(bool)]
        far = color_distance(core, background)
        ink = tuple(int(c) for c in np.median(core[far >= np.percentile(far, 60)], axis=0))
        # The letters, and the faint JPEG ripples around them, become the background colour.
        region[wide | (color_distance(region, background) <= 48)] = background.astype(np.uint8)
        return {"plain": True, "background": background, "ink": ink, "outline": None}
    # Light or dark letters: the sign of the strongest differences from the drawing.
    diff = grey.astype(np.int16)[mask.astype(bool)] - smooth.astype(np.int16)[mask.astype(bool)]
    light = (diff[np.abs(diff) >= np.percentile(np.abs(diff), 60)] > 0).mean() >= 0.5
    rgb[ry0:ry1, rx0:rx1] = cv2.inpaint(np.ascontiguousarray(region), wide.astype(np.uint8), max(3, size // 4),
                                        cv2.INPAINT_TELEA)
    white, black = (255, 255, 255), (0, 0, 0)
    return {"plain": False, "background": None, "ink": white if light else black, "outline": black if light else white}


def text_places(rgb, block, cleaned):
    """Where the translation can go, as rectangles: inside a plain bubble, the
    largest rectangles of a few shapes that fit in it; on a drawing, where
    the text was."""
    import cv2
    import numpy as np
    x0, y0, x1, y1 = block["rect"]
    if not cleaned["plain"]:
        return [block["rect"]]
    h, w = rgb.shape[:2]
    size = block["size"]
    span = max(x1 - x0, y1 - y0)
    wx0, wy0, wx1, wy1 = max(0, x0 - span), max(0, y0 - span), min(w, x1 + span), min(h, y1 + span)
    same = (color_distance(rgb[wy0:wy1, wx0:wx1], cleaned["background"]) <= 32).astype(np.uint8)
    count, labels = cv2.connectedComponents(same, connectivity=4)
    inside = labels[y0 - wy0:y1 - wy0, x0 - wx0:x1 - wx0]
    inside = inside[inside > 0]
    if not inside.size:
        return [block["rect"]]
    pad = max(2, size // 4)
    bubble = cv2.erode((labels == np.bincount(inside).argmax()).astype(np.uint8),
                       np.ones((2 * pad + 1, 2 * pad + 1), np.uint8))
    blocked = cv2.integral(1 - bubble)
    bh, bw = bubble.shape

    def fits(cx, cy, hw, hh):
        a, b, c, d = int(cx - hw), int(cy - hh), int(cx + hw), int(cy + hh)
        if a < 0 or b < 0 or c > bw or d > bh:
            return False
        return blocked[d, c] - blocked[b, c] - blocked[d, a] + blocked[b, a] == 0

    ys, xs = np.nonzero(bubble)
    centres = [((x0 + x1) / 2 - wx0, (y0 + y1) / 2 - wy0)]
    if len(xs):
        centres.append(((xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2))
    places = []
    for cx, cy in centres:
        for aspect in (0.7, 1.0, 1.4, 2.0, 2.8, 4.0):
            low, high = 0, max(bw, bh)
            while low < high:
                mid = (low + high + 1) // 2
                if fits(cx, cy, mid * aspect / 2, mid / 2):
                    low = mid
                else:
                    high = mid - 1
            if low >= 8:
                half = low * aspect / 2
                places.append((int(cx - half) + wx0, int(cy - low / 2) + wy0, int(cx + half) + wx0,
                               int(cy + low / 2) + wy0))
    places.sort(key=lambda r: -(r[2] - r[0]) * (r[3] - r[1]))
    return places or [block["rect"]]


def script_of(text):
    if re.search(r"[\uac00-\ud7af\u1100-\u11ff]", text):
        return "ko"
    if re.search(r"[\u3040-\u30ff]", text):
        return "ja"
    if re.search(r"[\u3400-\u4dbf\u4e00-\u9fff]", text):
        return "zh"
    return "latin"


def wrap_text(draw, text, font, width, cjk, hard=False):
    """The text in lines no wider than width; None if a word is too wide
    (with hard=True, such a word is split instead)."""
    lines = []
    for paragraph in text.split("\n"):
        line = ""
        for word in (list(paragraph.replace(" ", "")) if cjk else paragraph.split()):
            while hard and len(word) > 1 and draw.textlength(word, font=font) > width:
                cut = len(word) - 1
                while cut > 1 and draw.textlength(word[:cut] + "-", font=font) > width:
                    cut -= 1
                if line:
                    lines.append(line)
                    line = ""
                lines.append(word[:cut] + ("" if cjk else "-"))
                word = word[cut:]
            trial = word if not line else line + ("" if cjk else " ") + word
            if draw.textlength(trial, font=font) <= width:
                line = trial
            elif not hard and draw.textlength(word, font=font) > width:
                return None
            elif not line:  # one letter wider than the room
                line = word
            else:
                lines.append(line)
                line = word
        lines.append(line)
    return lines


def write_text(image, text, places, cleaned, size, font_name="", capitals=False):
    """Writes the text centred in the place where it can be largest."""
    from PIL import ImageDraw, ImageFont
    kind = script_of(text)
    cjk = kind != "latin"
    path = find_font(SCRIPT_FONTS[kind]) if cjk else find_font(LATIN_FONTS, font_name)
    text = text.upper() if capitals and not cjk else text
    draw = ImageDraw.Draw(image)
    fonts = {}

    def font_at(px):
        if px not in fonts:
            fonts[px] = ImageFont.truetype(path, px) if path else ImageFont.load_default(px)
        return fonts[px]

    smallest, largest = max(9, int(size * 0.35)), max(10, int(size * 0.9))
    best = None
    for place in places:
        width, height = max(8, place[2] - place[0]), max(8, place[3] - place[1])
        low, high = smallest if best is None else best[0] + 1, largest
        while low <= high:
            px = (low + high) // 2
            lines = wrap_text(draw, text, font_at(px), width, cjk)
            if lines is not None and int(px * 1.15) * len(lines) <= height:
                best, low = (px, lines, place), px + 1
            else:
                high = px - 1
    if best is None:  # too long even small: the smallest size, past the edges if it must
        place = max(places, key=lambda r: (r[2] - r[0]) * (r[3] - r[1]))
        best = (smallest, wrap_text(draw, text, font_at(smallest), max(8, place[2] - place[0]), cjk, True), place)
    px, lines, (x0, y0, x1, y1) = best
    step = int(px * 1.15)
    top = y0 + ((y1 - y0) - step * len(lines)) / 2
    outline = cleaned["outline"]
    for k, line in enumerate(lines):
        draw.text(((x0 + x1) / 2, top + k * step), line, font=font_at(px), fill=cleaned["ink"], anchor="ma",
                  stroke_width=max(2, px // 7) if outline else 0, stroke_fill=outline)


class Tools:
    class Valves(BaseModel):
        llama_url: str = Field(default="__LLAMA_URL__", description="llama-server's chat API.")
        model: str = Field(default="__MODEL__", description="The model name llama-server answers to.")
        thinking: bool = Field(
            default=False,
            description="Let the model think before each picture's answer: sometimes better on hard pages, much slower.")
        max_answer_tokens: int = Field(default=4096, ge=256, le=65536, description="Longest answer per picture.")
        max_pictures: int = Field(default=2000, ge=1, le=100000, description="At most this many pictures per run.")
        results_folder: str = Field(default="__RESULTS__", description="Every run's results are also saved here.")
        work_folder: str = Field(default="__WORK__", description="Archives are unpacked here while they are read.")
        folders_on_this_pc: bool = Field(
            default=True, description="Let admins name a folder or archive on this PC (e.g. E:\\Manga\\Vol1).")
        seven_zip: str = Field(default="", description="7z.exe, if 7-Zip is somewhere else.")
        font: str = Field(
            default="comicbd.ttf",
            description="Font for translations put on pictures: a file in Windows' Fonts folder (comicbd.ttf is Comic"
                        " Sans MS Bold; also arialbd.ttf, segoeuib.ttf) or the full path of any .ttf or .otf, such as"
                        " a comic lettering font you installed. Chinese, Japanese and Korean get a font for their"
                        " script.")
        capitals: bool = Field(default=False, description="Write translations on pictures in capitals, like most comics.")
        sound_effects: bool = Field(
            default=False,
            description="Also replace sound effects drawn into the art. Off, they stay: replacing them smudges the"
                        " drawing under them.")
        show_in_chat: int = Field(
            default=20, ge=0, le=1000,
            description="Show at most this many finished pictures in the chat; all are saved in the results folder.")

    def __init__(self):
        self.valves = self.Valves()

    async def read_pictures_in_archive(
        self,
        instruction: str,
        source: str = "",
        __user__: dict = None,
        __metadata__: dict = None,
        __files__: list = None,
        __event_emitter__=None,
        __model__: dict = None,
    ) -> str:
        """
        Opens an archive attached to the chat (zip, rar, 7z, tar, cbz, cbr), a folder or archive on this PC, or the many pictures attached to a message, and handles every picture one at a time with your own vision, following the instruction. Use it whenever the user asks to translate, transcribe, describe or check all the pictures in an archive, a zip or a folder, or when a note says there are more pictures attached than you can look at in one go. The results are text; to put a translation onto the pictures themselves, use put_translation_on_pictures instead. Each picture's result is shown to the user as it is done. Afterwards, don't repeat the results: say in a sentence or two what was done and offer help.
        :param instruction: What to do with each picture, in the user's words, e.g. "Transcribe all the text and translate it into English".
        :param source: Optional. The archive's file name in the chat, "attached pictures" for the pictures attached to the message, or a folder or archive path on this PC such as E:\\Manga\\Vol1. Leave empty for the archive attached most recently.
        """
        async def status(text, done=False):
            if __event_emitter__:
                await __event_emitter__({"type": "status", "data": {"description": text, "done": done}})

        user = __user__ or {}
        model_id = self._model_id(__model__)
        work = None
        try:
            loose = self._loose_pictures(source, __metadata__ or {}, __files__ or [])
            found = (f"{len(loose)} attached pictures", None) if loose else \
                await self._find_source(source, __metadata__ or {}, __files__ or [], user)
            if isinstance(found, str):
                await status(found, True)
                return found
            title, path = found
            await status(f"Opening {title}...")
            Path(self.valves.work_folder).mkdir(parents=True, exist_ok=True)
            work = Path(tempfile.mkdtemp(prefix="unpack-", dir=self.valves.work_folder))
            if loose:
                root = work / "pictures"
                await asyncio.to_thread(self._write_pictures, loose, root)
            elif path.is_dir():
                root = path
            else:
                error = await asyncio.to_thread(self._unpack, path, work)
                if error:
                    await status(error, True)
                    return error
                root = work
            pictures = await asyncio.to_thread(self._collect, root, work)
            if not pictures:
                text = f"{title} has no pictures in it (looked for {', '.join(PICTURE_ENDINGS)})."
                await status(text, True)
                return text
            total = len(pictures)
            pictures = pictures[: self.valves.max_pictures]
            results = []
            started = time.monotonic()
            for n, (name, file) in enumerate(pictures, 1):
                await status(f"Picture {n} of {len(pictures)}: {name}")
                try:
                    url, thumb = await asyncio.to_thread(self._prepare, file)
                    answer = await asyncio.to_thread(self._ask, instruction, url, n, len(pictures), name, model_id)
                except ConnectionError as exc:
                    text = f"Stopped at picture {n}: {exc}"
                    await status(text, True)
                    results.append((name, None, text))
                    break
                except Exception as exc:
                    answer, thumb = f"(Could not read this picture: {exc})", None
                results.append((name, thumb, answer))
                if __event_emitter__ and (len(pictures) <= 40 or n % 3 == 0 or n == len(pictures)):
                    await __event_emitter__({"type": "embeds", "data": {
                        "embeds": [self._page(title, instruction, results, len(pictures))], "replace": True}})
            saved = await asyncio.to_thread(self._save, title, instruction, results)
            minutes = (time.monotonic() - started) / 60
            note = f" ({total - len(pictures)} more were left out: the limit is {self.valves.max_pictures})" \
                if total > len(pictures) else ""
            await status(f"Read {len(results)} pictures from {title} in {minutes:.1f} min{note}.", True)
            text = "\n\n".join(f"### {n}. {name}\n{answer}" for n, (name, _, answer) in enumerate(results, 1))
            if len(text) > 60000:
                text = text[:60000] + "\n\n(The rest is in the saved file.)"
            return (f"Done: {len(results)} pictures from {title}{note}. Every result is already shown to the user"
                    f" in full{f' and saved to {saved}' if saved else ''}. Don't repeat them: say briefly what was"
                    f" done and offer help. The results, for questions about them:\n\n{text}")
        finally:
            if work is not None:
                shutil.rmtree(work, ignore_errors=True)

    async def put_translation_on_pictures(
        self,
        language: str = "English",
        source: str = "",
        notes: str = "",
        __user__: dict = None,
        __metadata__: dict = None,
        __files__: list = None,
        __messages__: list = None,
        __event_emitter__=None,
        __model__: dict = None,
        __request__=None,
        __chat_id__: str = None,
        __message_id__: str = None,
    ) -> str:
        """
        Puts a translation onto pictures in place of their text, like a scanlation: finds each piece of text (speech bubbles, captions, signs), erases it and writes the translation there, then shows the new pictures. Use it when the user asks to put or write the translation on the picture, to replace or cover the (Japanese, Chinese, Korean...) text, or for translated manga or comic pages as pictures. Works on pictures attached in this chat, an attached archive (zip, cbz, rar, 7z) or a folder on this PC. Afterwards say briefly what was done; don't repeat the translations unless asked.
        :param language: The language to write on the pictures, e.g. "English".
        :param source: Optional. Leave empty for the pictures of the latest message that has pictures. Or "all pictures in this chat", "attached pictures", an archive's file name in the chat, or a folder or archive path on this PC such as E:\\Manga\\Vol1.
        :param notes: Optional. The user's wishes for the translation, and anything already agreed in this chat that the pictures should match (names, terms, lines already translated).
        """
        async def status(text, done=False):
            if __event_emitter__:
                await __event_emitter__({"type": "status", "data": {"description": text, "done": done}})

        user = __user__ or {}
        metadata = __metadata__ or {}
        language = (language or "").strip() or "English"
        model_id = self._model_id(__model__)
        work = None
        try:
            Path(self.valves.work_folder).mkdir(parents=True, exist_ok=True)
            work = Path(tempfile.mkdtemp(prefix="letter-", dir=self.valves.work_folder))
            found = await self._letter_source(source, metadata, __files__ or [], __messages__ or [], user,
                                              __chat_id__, __message_id__, work)
            if isinstance(found, str):
                await status(found, True)
                return found
            title, pictures, packed = found
            total = len(pictures)
            pictures = pictures[: self.valves.max_pictures]
            stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", Path(title).stem or "pictures").strip(" .")[:60]
            tongue = re.sub(r"[^\w -]+", "", language)[:30]
            folder = Path(self.valves.results_folder) / f"{stem} - {tongue} {time.strftime('%Y-%m-%d %H%M%S')}"
            results, previous, shown, saved_names = [], [], 0, set()
            started = time.monotonic()
            for n, (name, path) in enumerate(pictures, 1):
                await status(f"Picture {n} of {len(pictures)}: {name}")
                try:
                    data, ending, pairs, note = await asyncio.to_thread(
                        self._letter_picture, path, language, notes, model_id, n, len(pictures), name, previous)
                except ConnectionError as exc:
                    results.append((name, None, [], f"stopped here: {exc}"))
                    break
                except Exception as exc:
                    data, ending, pairs, note = None, None, [], f"could not be done ({exc})"
                saved = None
                if data:
                    saved = await asyncio.to_thread(self._keep, folder, name, ending, data, saved_names)
                    if shown < self.valves.show_in_chat and __event_emitter__ and await self._show(
                            __request__, user, __chat_id__, __message_id__, name, ending, data, __event_emitter__):
                        shown += 1
                    previous = [t for _, t in pairs if t]
                results.append((name, saved, pairs, note))
            done = [r for r in results if r[1]]
            if not done:
                notes_seen = "; ".join(f"{name}: {note}" for name, _, _, note in results[:5] if note)
                text = f"No picture was changed ({notes_seen or 'no text found'})."
                await status(text, True)
                return text
            archive = await asyncio.to_thread(self._pack, folder, title, results) if packed and len(done) > 1 else None
            await asyncio.to_thread(self._transcript, folder, title, language, results)
            minutes = (time.monotonic() - started) / 60
            left = f"; {total - len(pictures)} more were left out (limit {self.valves.max_pictures})" \
                if total > len(pictures) else ""
            await status(f"Put the {language} translation on {len(done)} of {len(results)} pictures in"
                         f" {minutes:.1f} min{left}.", True)
            lines = []
            for n, (name, saved, pairs, note) in enumerate(results, 1):
                lines.append(f"### {n}. {name}" + (f" ({note})" if note else ""))
                lines += [f"- {o} -> {t}" if o else f"- {t}" for o, t in pairs if t]
            text = "\n".join(lines)
            if len(text) > 40000:
                text = text[:40000] + "\n(The rest is in the saved transcript.)"
            where = f"{folder}" + (f" and packed as {archive}" if archive else "")
            seen = (f" {shown} of them are shown in the chat" if shown < len(done) else " They are shown in the chat") \
                if shown else " They could not be shown in the chat"
            return (f"Done: the {language} translation is on {len(done)} of {len(results)} pictures from {title}"
                    f"{left}.{seen}, and all are saved in {where}. Don't repeat the translations: say briefly"
                    f" what was done and where the pictures are, and offer help. Pictures with no change: the"
                    f" note after the name says why. The text, for questions about it:\n\n{text}")
        finally:
            if work is not None:
                shutil.rmtree(work, ignore_errors=True)

    async def _letter_source(self, source, metadata, files, messages, user, chat_id, message_id, work):
        """The pictures to put a translation on: (title, [(name, path)],
        from an archive), or a text saying what is missing."""
        source = (source or "").strip().strip('"')
        low = source.casefold()
        archives = list(metadata.get("qwen4_archives") or []) + [
            f for f in files if isinstance(f, dict) and file_name(f).casefold().endswith(ARCHIVE_ENDINGS)]
        on_pc = re.match(r"^([A-Za-z]:[\\/]|\\\\|/|~)", source)
        named = source and any(low in file_name(a).casefold() for a in archives)
        groups = [] if on_pc or named else await self._chat_pictures(chat_id, message_id, messages, user, work)
        loose = self._loose_pictures(source or "attached pictures", metadata, files)
        generic = any(w in low for w in ("picture", "image", "attach", "chat", "all", "photo", "page"))
        if source and not (on_pc or named or generic) and groups:  # a picture's file name
            everything = [(name, path) for group in groups for name, path, _ in group]
            hits = [p for p in everything if p[0].casefold() == low] or [p for p in everything if low in p[0].casefold()]
            if hits:
                return (hits[0][0] if len(hits) == 1 else f"{len(hits)} pictures"), hits, False
        if not (on_pc or named):
            if loose:
                root = work / "attached"
                await asyncio.to_thread(self._write_pictures, loose, root)
                return f"{len(loose)} attached pictures", await asyncio.to_thread(self._collect, root, work), False
            if "all" in low and ("chat" in low or "picture" in low) and groups:
                pictures = [p for group in reversed(groups) for p in group]
                return f"{len(pictures)} pictures in this chat", pictures, False
            current = groups and groups[0][0][2]
            if groups and (current or not archives or "attach" in low or "picture" in low or "image" in low):
                pictures = [(name, path) for name, path, _ in groups[0]]
                return (pictures[0][0] if len(pictures) == 1 else f"{len(pictures)} pictures"), pictures, False
        found = await self._find_source(source if on_pc or named else "", metadata, files, user)
        if isinstance(found, str):
            if not (on_pc or named or archives):
                return ("No picture found in this chat. Attach the picture (or a zip, rar or 7z of pictures) and"
                        " ask again.")
            return found
        title, path = found
        if path.is_dir():
            root = path
        else:
            error = await asyncio.to_thread(self._unpack, path, work)
            if error:
                return error
            root = work
        pictures = await asyncio.to_thread(self._collect, root, work)
        if not pictures:
            return f"{title} has no pictures in it (looked for {', '.join(PICTURE_ENDINGS)})."
        return title, pictures, path.is_file()

    async def _chat_pictures(self, chat_id, message_id, messages, user, work):
        """Pictures the user attached in this chat, newest message first:
        [[(name, path, from the latest message)]]. From the chat as saved (the
        originals), else from the messages sent with this request."""
        groups = []
        try:
            from open_webui.models.chat_messages import ChatMessages
            from open_webui.models.files import Files
            from open_webui.storage.provider import Storage

            saved = chat_id and not str(chat_id).startswith("local:")
            history = await ChatMessages.get_messages_map_by_chat_id(chat_id) if saved else None
            if history:
                users = [k for k, m in history.items() if isinstance(m, dict) and m.get("role") == "user"]
                node = message_id if message_id in history else max(
                    users, key=lambda k: history[k].get("timestamp") or 0, default=None)
                seen, latest = set(), True
                while node and node in history and node not in seen:
                    seen.add(node)
                    message = history[node]
                    if message.get("role") == "user":
                        group = []
                        for item in message.get("files") or []:
                            inner = item.get("file") if isinstance(item, dict) and isinstance(item.get("file"), dict) else {}
                            kind = str(item.get("content_type") or (inner.get("meta") or {}).get("content_type") or "")
                            if not isinstance(item, dict) or not (kind.startswith("image/") or item.get("type") == "image"):
                                continue
                            file_id = item.get("id") or inner.get("id")
                            record = await Files.get_file_by_id(file_id) if file_id else None
                            if record is None or (record.user_id != user.get("id") and user.get("role") != "admin"):
                                continue
                            stored = Path(await asyncio.to_thread(Storage.get_file, record.path))
                            if stored.is_file():
                                group.append((file_name(item) or record.filename or stored.name, stored, latest))
                        if group:
                            groups.append(group)
                        latest = False
                    node = message.get("parentId")
        except Exception as exc:
            print(f"[qwen4 picture tool] chat lookup: {exc}")
        if groups:
            return groups
        latest = True
        for message in reversed(messages):  # a temporary chat
            content = message.get("content") if isinstance(message, dict) else None
            if not isinstance(message, dict) or message.get("role") != "user":
                continue
            urls = [p.get("image_url", {}).get("url") if isinstance(p.get("image_url"), dict) else p.get("image_url")
                    for p in content if isinstance(p, dict) and p.get("type") == "image_url"] \
                if isinstance(content, list) else []
            urls = [u for u in urls if isinstance(u, str) and u.startswith("data:image/")]
            if urls:
                root = Path(tempfile.mkdtemp(prefix="chat-", dir=work))
                await asyncio.to_thread(self._write_pictures, [{"url": u} for u in urls], root)
                groups.append([(p.name, p, latest) for p in sorted(root.iterdir(), key=lambda p: natural_key(p.name))])
            latest = False
        return groups

    def _letter_picture(self, path, language, notes, model_id, n, total, name, previous):
        """Puts the translation on one picture: (picture file, ending,
        [(original, translation)], note)."""
        import numpy as np
        from PIL import Image, ImageOps

        Image.MAX_IMAGE_PIXELS = max(Image.MAX_IMAGE_PIXELS or 0, 1_000_000_000)
        with Image.open(path) as opened:
            kind = (opened.format or "").upper()
            grey = opened.mode in ("1", "L", "LA", "I;16")
            if getattr(opened, "is_animated", False):
                opened.seek(0)
            picture = ImageOps.exif_transpose(opened)
            alpha = picture.getchannel("A") if "A" in picture.getbands() else None
            rgb = np.array(picture.convert("RGB"))
        blocks = group_lines(text_lines(rgb))
        if not blocks:
            return None, None, [], "no text found"
        info = MODELS.get(model_id) or next(iter(MODELS.values()), {})
        read_pixels = float(info.get("read_mp") or 2.0) * 1_000_000
        effects = "" if self.valves.sound_effects else EFFECTS_KEPT
        system = LETTER_SYSTEM.replace("{effects}", effects)
        wishes = f"\n\nThe user's wishes and what was agreed in the chat: {notes.strip()}" if notes and notes.strip() else ""
        before = " / ".join(previous)[:1200]
        context = f"\n\nFor continuity, the page before this one reads: {before}" if before else ""
        found = {}
        parts = picture_parts(blocks, rgb.shape[1], rgb.shape[0], read_pixels)
        for p, ((cx0, cy0, cx1, cy1), members) in enumerate(parts, 1):
            crop = rgb[cy0:cy1, cx0:cx1]
            rects = [(b[0] - cx0, b[1] - cy0, b[2] - cx0, b[3] - cy0, blocks[i]["size"])
                     for i in members for b in [blocks[i]["rect"]]]
            out = io.BytesIO()
            marked_picture(crop, rects).save(out, "JPEG", quality=92)
            url = "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
            cw, ch = max(1, cx1 - cx0), max(1, cy1 - cy0)
            where = "; ".join(f"box {k}: ({r[0] * 1000 // cw}, {r[1] * 1000 // ch})-({r[2] * 1000 // cw},"
                              f" {r[3] * 1000 // ch})" for k, r in enumerate(rects, 1))
            part = f", part {p} of {len(parts)}" if len(parts) > 1 else ""
            ask = (f"Read and translate the text in boxes 1 to {len(rects)} into {language}.{wishes}{context}\n\n"
                   f"Where the boxes are, as (left, top)-(right, bottom) in thousandths of the picture's width and"
                   f" height: {where}.\n\n(Picture {n} of {total}: {name}{part})")
            limit = max(int(self.valves.max_answer_tokens), 160 * len(rects) + 400)
            answer = self._chat(system, ask, url, model_id, limit)
            boxes = parse_boxes(answer)
            if not boxes:  # once more, plainly
                boxes = parse_boxes(self._chat(system, ask + "\n\nAnswer with the JSON list only.", url, model_id, limit))
            for k, i in enumerate(members, 1):
                if k in boxes:
                    found[i] = boxes[k]
        pairs = [found[i] for i in range(len(blocks)) if i in found and (found[i][0] or found[i][1])]
        changed = []
        for i, block in enumerate(blocks):  # first take all the old text out...
            original, translation = found.get(i, ("", ""))
            if translation and (original or not block.get("small")) and re.search(r"\w", translation):
                cleaned = erase_text(rgb, block)
                if cleaned:
                    changed.append((i, block, cleaned))
        if not changed:
            return None, None, pairs, "no text to replace" if found else "the model gave no translation"
        image = Image.fromarray(rgb)
        for i, block, cleaned in changed:  # ...then write the new, each where the others leave room
            write_text(image, found[i][1], text_places(np.asarray(image), block, cleaned), cleaned, block["size"],
                       self.valves.font, self.valves.capitals)
        if grey:  # a black-and-white page stays one (smaller files)
            image = image.convert("L")
        if alpha is not None:
            image.putalpha(alpha)
        out = io.BytesIO()
        if kind == "JPEG" and alpha is None:
            image.save(out, "JPEG", quality=95)
            return out.getvalue(), ".jpg", pairs, ""
        if kind == "WEBP":
            image.save(out, "WEBP", quality=95)
            return out.getvalue(), ".webp", pairs, ""
        image.save(out, "PNG", optimize=False)
        return out.getvalue(), ".png", pairs, ""

    @staticmethod
    def _keep(folder, name, ending, data, taken):
        """Saves a finished picture under its own name (and folders) in the
        results folder; returns its path."""
        relative = Path(*[re.sub(r'[<>:"|?*\x00-\x1f]+', "_", part).strip(" .") or "_"
                          for part in re.split(r"[\\/]+", name) if part not in ("", ".", "..")])
        target = folder / relative.with_suffix(ending)
        k = 2
        while str(target).casefold() in taken:
            target = target.with_name(f"{relative.stem} ({k}){ending}")
            k += 1
        taken.add(str(target).casefold())
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return target

    async def _show(self, request, user, chat_id, message_id, name, ending, data, emit):
        """Shows a finished picture in the chat, as Open WebUI shows the
        pictures it makes."""
        kind = {".jpg": "image/jpeg", ".webp": "image/webp"}.get(ending, "image/png")
        try:
            from open_webui.models.users import UserModel
            from open_webui.routers.images import upload_image

            if request is None:
                raise RuntimeError("no request")
            saved = chat_id and message_id and not str(chat_id).startswith("local:")
            _, image = await upload_image(request, data, kind, {"chat_id": chat_id, "message_id": message_id}
                                          if saved else {}, UserModel(**user), name=Path(name).stem[:80] + " translated")
            await emit({"type": "files", "data": {"files": [{"type": "image", **image}]}})
            return True
        except Exception as exc:
            print(f"[qwen4 picture tool] could not add {name} to the chat's files ({exc}); showing a copy.")
        try:  # a smaller copy, inside the chat itself
            from PIL import Image

            picture = Image.open(io.BytesIO(data)).convert("RGB")
            picture.thumbnail((1600, 1600 * 4))
            out = io.BytesIO()
            picture.save(out, "JPEG", quality=85)
            url = "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
            await emit({"type": "files", "data": {"files": [{"type": "image", "url": url, "name": name}]}})
            return True
        except Exception as exc:
            print(f"[qwen4 picture tool] could not show {name}: {exc}")
            return False

    @staticmethod
    def _pack(folder, title, results):
        """The finished pictures as one archive next to their folder (a .cbz
        for a comic archive), for a comic reader."""
        try:
            ending = ".cbz" if Path(title).suffix.casefold() in (".cbz", ".cbr", ".cb7", ".cbt") else ".zip"
            target = folder.with_name(folder.name + ending)
            with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as z:
                for _, saved, _, _ in results:
                    if saved:
                        z.write(saved, saved.relative_to(folder).as_posix())
            return str(target)
        except OSError as exc:
            print(f"[qwen4 picture tool] could not pack the pictures: {exc}")
            return None

    @staticmethod
    def _transcript(folder, title, language, results):
        try:
            folder.mkdir(parents=True, exist_ok=True)
            lines = [title, f"Translated into {language}", ""]
            for n, (name, _, pairs, note) in enumerate(results, 1):
                lines.append(f"=== {n}. {name}" + (f" ({note})" if note else "") + " ===")
                for original, translation in pairs:
                    lines += [original, f"  -> {translation or '(left as it is)'}", ""]
                lines.append("")
            (folder / "translation.txt").write_text("\n".join(lines), encoding="utf-8")
        except OSError as exc:
            print(f"[qwen4 picture tool] could not save the transcript: {exc}")

    def _chat(self, system, text, url, model_id=None, max_tokens=None):
        """One question about one picture to llama-server; the answer text."""
        think = bool(self.valves.thinking)
        model_id = model_id or self.valves.model
        sampling = (MODELS.get(model_id) or next(iter(MODELS.values())))["thinking" if think else "direct"]
        body = {
            "model": model_id,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": [{"type": "text", "text": text},
                                             {"type": "image_url", "image_url": {"url": url}}]},
            ],
            "stream": False,
            "max_tokens": int(max_tokens or self.valves.max_answer_tokens) * (3 if think else 1),
            **sampling,
        }
        if not think:
            body["reasoning_effort"] = "off"  # as the No thinking preset
        request = urllib.request.Request(self.valves.llama_url, data=json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=1800) as response:
                data = json.loads(response.read())
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"llama-server answered HTTP {exc.code} {detail}".strip())
        except urllib.error.URLError as exc:
            raise ConnectionError(f"llama-server is not answering ({exc.reason}).")
        message = (data.get("choices") or [{}])[0].get("message") or {}
        return re.sub(r"(?s)^.*?</think>", "", message.get("content") or "").strip()

    def _model_id(self, model):
        """The chat's model as llama-server knows it (a preset counts as its
        base model); otherwise the one in the settings."""
        if isinstance(model, dict):
            info = model.get("info") if isinstance(model.get("info"), dict) else {}
            for model_id in (info.get("base_model_id"), model.get("id")):
                if isinstance(model_id, str) and model_id in MODELS:
                    return model_id
        return self.valves.model

    @staticmethod
    def _loose_pictures(source, metadata, files):
        """Pictures of a message with more than the model can look at in one go;
        the pictures filter puts them in metadata["qwen4_pictures"]."""
        loose = [p for p in metadata.get("qwen4_pictures") or [] if isinstance(p, dict) and p.get("url")]
        source = (source or "").strip().strip('"').casefold()
        if not loose or re.match(r"^([a-z]:[\\/]|\\\\|/|~)", source):
            return []
        archives = list(metadata.get("qwen4_archives") or []) + [
            f for f in files if isinstance(f, dict) and file_name(f).casefold().endswith(ARCHIVE_ENDINGS)]
        if not archives or "picture" in source or "attached" in source or "image" in source:
            return loose
        return []

    @staticmethod
    def _write_pictures(pictures, root):
        root.mkdir(parents=True, exist_ok=True)
        endings = {"jpeg": ".jpg", "jpg": ".jpg", "png": ".png", "webp": ".webp", "gif": ".gif", "bmp": ".bmp",
                   "tiff": ".tif", "avif": ".avif", "heic": ".heic", "heif": ".heif"}
        width = len(str(len(pictures)))
        names = [re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", str(p.get("name") or "")).strip(" .") for p in pictures]
        # By file name, read in name order (page2 before page10): uploads finish in any
        # order. Without names, or with repeats, numbered in the order attached.
        if not all(names) or len({n.casefold() for n in names}) != len(names):
            names = [""] * len(pictures)
        for n, (picture, name) in enumerate(zip(pictures, names), 1):
            head, _, data = picture["url"].partition(",")
            kind = head[5:].split(";")[0].split("/")[-1].casefold()
            ending = endings.get(kind, ".png")
            if name:
                name = name if name.casefold().endswith(PICTURE_ENDINGS) else name + ending
            (root / (name or f"Picture {n:0{width}d}{ending}")).write_bytes(base64.b64decode(data))

    async def _find_source(self, source, metadata, files, user):
        attached = list(metadata.get("qwen4_archives") or []) + [
            f for f in files if isinstance(f, dict) and file_name(f).casefold().endswith(ARCHIVE_ENDINGS)]
        source = (source or "").strip().strip('"')
        if re.match(r"^([A-Za-z]:[\\/]|\\\\|/|~)", source):
            if not self.valves.folders_on_this_pc or user.get("role") != "admin":
                return "Only an admin can name a folder or file on this PC; attach the archive to the chat instead."
            path = Path(source).expanduser()
            if path.is_dir() or (path.is_file() and path.name.casefold().endswith(ARCHIVE_ENDINGS)):
                return path.name or str(path), path
            return f"{source} is not a folder or an archive (zip, rar, 7z, tar) on this PC."
        if not attached:
            return ("No archive is attached to this chat. Attach a zip, rar, 7z or tar file with the + button,"
                    " or give a folder on this PC.")
        chosen = attached[-1]
        if source:
            matches = [f for f in attached if file_name(f).casefold() == source.casefold()] or \
                      [f for f in attached if source.casefold() in file_name(f).casefold()]
            if not matches:
                return f"No archive called {source} is attached; attached: {', '.join(map(file_name, attached))}."
            chosen = matches[-1]
        inner = chosen.get("file") if isinstance(chosen.get("file"), dict) else {}
        file_id = chosen.get("id") or inner.get("id")
        stored = inner.get("path")
        try:
            from open_webui.models.files import Files
            from open_webui.storage.provider import Storage

            record = await Files.get_file_by_id(file_id) if file_id else None
            if record is not None:
                if record.user_id != user.get("id") and user.get("role") != "admin":
                    return "That archive belongs to someone else."
                stored = record.path
            if stored:
                stored = await asyncio.to_thread(Storage.get_file, stored)
        except Exception as exc:
            print(f"[qwen4 archive tool] file lookup: {exc}")
        if not stored or not Path(stored).is_file():
            return f"The file of {file_name(chosen)} could not be found; attach it again."
        return file_name(chosen), Path(stored)

    def _unpack(self, archive, into):
        """Unpacks archive into the folder; returns an error text or None."""
        low = archive.name.casefold()
        try:
            if zipfile.is_zipfile(archive):
                with zipfile.ZipFile(archive) as z:
                    members = [m for m in z.infolist() if not m.is_dir()
                               and m.filename.casefold().endswith(PICTURE_ENDINGS + ARCHIVE_ENDINGS)]
                    for m in members:
                        z.extract(m, into)  # zipfile drops ".." and drive letters
                return None
            if tarfile.is_tarfile(archive):
                with tarfile.open(archive) as t:
                    members = [m for m in t.getmembers() if m.isfile()
                               and m.name.casefold().endswith(PICTURE_ENDINGS + ARCHIVE_ENDINGS)]
                    try:
                        t.extractall(into, members=members, filter="data")
                    except TypeError:  # Python without extraction filters
                        safe = [m for m in members if not m.name.startswith(("/", "\\")) and ".." not in m.name]
                        t.extractall(into, members=safe)
                return None
        except (zipfile.BadZipFile, tarfile.TarError, RuntimeError, OSError) as exc:
            if LOCKED.search(str(exc)):
                return f"{archive.name} is password-protected; unpack it yourself and give the folder instead."
            if not low.endswith((".rar", ".cbr", ".7z", ".cb7")):
                return f"Could not unpack {archive.name}: {exc}"
        tried, hints = [], []
        for command in self._unpackers(archive, into):
            tried.append(Path(command[0]).name)
            try:
                done = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                      stderr=subprocess.STDOUT, timeout=3600,
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            except (OSError, subprocess.TimeoutExpired) as exc:
                print(f"[qwen4 archive tool] {command[0]}: {exc}")
                continue
            output = done.stdout.decode("utf-8", "replace")
            seven_zip = Path(command[0]).stem.casefold().startswith("7z")
            if done.returncode == 0 or (seven_zip and done.returncode == 1):  # 7-Zip: 1 is a warning
                return None
            if LOCKED.search(output):
                return f"{archive.name} is password-protected; unpack it yourself and give the folder instead."
            print(f"[qwen4 archive tool] {command[0]} failed: {output[-500:]}")
            hints.append(output)
            for leftover in Path(into).iterdir():  # a half-unpacked try
                shutil.rmtree(leftover, ignore_errors=True) if leftover.is_dir() else leftover.unlink()
        if not tried:
            return (f"Nothing on this PC can unpack {archive.name}. Install 7-Zip (7-zip.org), or unpack it"
                    " yourself and give the folder.")
        if "7z" not in " ".join(tried).casefold():
            return (f"Windows' own unpacker could not open {archive.name}" + (" (a solid RAR)" if any(
                "solid" in h.casefold() for h in hints) else "") + ". Install 7-Zip (7-zip.org) and try again.")
        return f"Could not unpack {archive.name} with {', '.join(tried)}; it may be damaged or password-protected."

    def _unpackers(self, archive, into):
        seven = [self.valves.seven_zip] if self.valves.seven_zip else []
        for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"),
                     os.environ.get("ProgramW6432")):
            if base:
                seven.append(str(Path(base) / "7-Zip" / "7z.exe"))
        seven += [str(p) for p in sorted(Path("__SEVEN_ZIP_DIR__").rglob("7z.exe"))]  # from the installer
        seven += [shutil.which(n) for n in ("7z", "7zz", "7za")]
        for exe in dict.fromkeys(s for s in seven if s and Path(s).is_file()):
            # A made-up password: an encrypted archive fails at once instead of asking.
            yield [exe, "x", "-y", "-bd", "-pqwen4-no-password", f"-o{into}", str(archive)]
        if archive.name.casefold().endswith((".rar", ".cbr")):
            for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)")):
                exe = Path(base or "") / "WinRAR" / "UnRAR.exe"
                if base and exe.is_file():
                    yield [str(exe), "x", "-y", "-p-", str(archive), str(into) + os.sep]
        # bsdtar (Windows' own tar.exe) reads zip, 7z, rar and tar.
        for exe in dict.fromkeys(e for e in (shutil.which("bsdtar"), shutil.which("tar") if os.name == "nt" else None) if e):
            yield [exe, "-xf", str(archive), "-C", str(into)]

    def _collect(self, root, work, depth=0):
        """Pictures under root, in reading order (page2 before page10).
        Archives inside are unpacked too, two levels deep."""
        found = []
        for path in sorted(Path(root).rglob("*"), key=lambda p: natural_key(str(p.relative_to(root)))):
            if not path.is_file() or path.name.startswith("._") or "__MACOSX" in path.parts:
                continue
            low = path.name.casefold()
            rel = str(path.relative_to(root)).replace("\\", "/")
            if low.endswith(PICTURE_ENDINGS):
                found.append((rel, path))
            elif low.endswith(ARCHIVE_ENDINGS) and depth < 2:
                inner = Path(tempfile.mkdtemp(prefix="inner-", dir=work))
                if self._unpack(path, inner) is None:
                    found += [(f"{rel}/{name}", p) for name, p in self._collect(inner, work, depth + 1)]
        return found

    def _prepare(self, path):
        """The picture as a data URL, plus a small thumbnail for the results."""
        raw = path.read_bytes()
        from PIL import Image, ImageOps

        Image.MAX_IMAGE_PIXELS = max(Image.MAX_IMAGE_PIXELS or 0, 1_000_000_000)  # long webtoon strips
        image = Image.open(io.BytesIO(raw))
        kind = image.format
        sideways = kind == "JPEG" and image.getexif().get(0x0112, 1) not in (0, 1)
        if kind in ("JPEG", "PNG") and not sideways and len(raw) < 70_000_000:
            url = f"data:image/{kind.lower()};base64," + base64.b64encode(raw).decode("ascii")
        else:  # llama.cpp reads JPEG and PNG for sure; turned upright, full size
            image = ImageOps.exif_transpose(image)
            if getattr(image, "is_animated", False):
                image.seek(0)
            image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            out = io.BytesIO()
            if kind == "JPEG" or len(raw) >= 70_000_000:
                image.convert("RGB").save(out, "JPEG", quality=95, subsampling=0)
                url = "data:image/jpeg;base64,"
            else:
                image.save(out, "PNG")
                url = "data:image/png;base64,"
            url += base64.b64encode(out.getvalue()).decode("ascii")
        thumb = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
        thumb.thumbnail((200, 280))
        out = io.BytesIO()
        thumb.convert("RGB").save(out, "JPEG", quality=70)
        return url, "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")

    def _ask(self, instruction, url, n, total, name, model_id=None):
        answer = self._chat(SYSTEM, f"{instruction}\n\n(Picture {n} of {total}: {name})", url, model_id)
        return answer or "(No answer for this picture.)"

    def _page(self, title, instruction, results, total):
        rows = []
        for n, (name, thumb, answer) in enumerate(results, 1):
            picture = f'<img src="{thumb}" alt="">' if thumb else ""
            rows.append(f'<section><div class="pic">{picture}</div><div class="txt"><h3>{n}. {html.escape(name)}'
                        f'</h3><div class="ans">{html.escape(answer)}</div></div></section>')
        progress = "" if len(results) >= total else f" ({len(results)} of {total} so far)"
        plain = "\n\n".join(f"=== {n}. {name} ===\n{answer}" for n, (name, _, answer) in enumerate(results, 1))
        def js(value):  # safe inside <script>
            return json.dumps(value).replace("</", "<\\/")

        save = (f'<button onclick="save()">Save as text</button><script>const TEXT={js(plain)};'
                f'const NAME={js(Path(title).stem + " results.txt")};'
                'function save(){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([TEXT],'
                '{type:"text/plain;charset=utf-8"}));a.download=NAME;a.click()}</script>')
        # Open WebUI sizes the panel to the height the page reports.
        height = ('<script>function h(){parent.postMessage({type:"iframe:height",height:'
                  'document.documentElement.scrollHeight+4},"*")}addEventListener("load",h);'
                  'new ResizeObserver(h).observe(document.body);h()</script>')
        return ("<!DOCTYPE html><html><head><meta charset='utf-8'><style>"
                "body{font:14px/1.5 system-ui,sans-serif;margin:0;padding:8px;color:#222;background:transparent}"
                "@media (prefers-color-scheme:dark){body{color:#ddd}section{border-color:#444!important}}"
                "header{font-weight:600;margin-bottom:6px}header span{font-weight:400;opacity:.7}"
                "section{display:flex;gap:12px;padding:10px 0;border-top:1px solid #ddd}"
                ".pic img{max-width:120px;border:1px solid #ccc;border-radius:4px}.txt{flex:1;min-width:0}"
                "button{font:inherit;font-size:12px;margin-top:6px;padding:2px 10px;border:1px solid #aaa;"
                "border-radius:6px;background:transparent;color:inherit;cursor:pointer}"
                "h3{margin:0 0 4px;font-size:13px;opacity:.75;word-break:break-all}"
                ".ans{white-space:pre-wrap;word-wrap:break-word}</style></head><body>"
                f"<header>{html.escape(title)}{progress}<br><span>{html.escape(instruction)}</span><br>{save}"
                "</header>" + "".join(rows) + height + "</body></html>")

    def _save(self, title, instruction, results):
        try:
            folder = Path(self.valves.results_folder)
            folder.mkdir(parents=True, exist_ok=True)
            stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", Path(title).stem or "pictures")[:80]
            path = folder / f"{stem} {time.strftime('%Y-%m-%d %H%M%S')}.txt"
            lines = [title, instruction, ""]
            for n, (name, _, answer) in enumerate(results, 1):
                lines += [f"=== {n}. {name} ===", answer, ""]
            path.write_text("\n".join(lines), encoding="utf-8")
            return str(path)
        except OSError as exc:
            print(f"[qwen4 archive tool] could not save the results: {exc}")
            return None
'''
# What Open WebUI 0.14 makes of the tool above (its tools/create), stored with it.
ARCHIVE_TOOL_SPECS = [{
    "name": "read_pictures_in_archive",
    "description": "Opens an archive attached to the chat (zip, rar, 7z, tar, cbz, cbr), a folder or archive on"
                   " this PC, or the many pictures attached to a message, and handles every picture one at a time"
                   " with your own vision, following the instruction. Use it whenever the user asks to translate,"
                   " transcribe, describe or check all the pictures in an archive, a zip or a folder, or when a"
                   " note says there are more pictures attached than you can look at in one go. The results are"
                   " text; to put a translation onto the pictures themselves, use put_translation_on_pictures"
                   " instead. Each picture's result is shown to the user as it is done. Afterwards, don't repeat"
                   " the results: say in a sentence or two what was done and offer help.",
    "parameters": {
        "properties": {
            "instruction": {"description": "What to do with each picture, in the user's words, e.g. \"Transcribe"
                                           " all the text and translate it into English\".",
                            "type": "string"},
            "source": {"default": "",
                       "description": "Optional. The archive's file name in the chat, \"attached pictures\" for the"
                                      " pictures attached to the message, or a folder or archive path on this PC"
                                      " such as E:\\Manga\\Vol1. Leave empty for the archive attached most"
                                      " recently.",
                       "type": "string"},
        },
        "required": ["instruction"],
        "type": "object",
    },
}, {
    "name": "put_translation_on_pictures",
    "description": "Puts a translation onto pictures in place of their text, like a scanlation: finds each piece of"
                   " text (speech bubbles, captions, signs), erases it and writes the translation there, then shows"
                   " the new pictures. Use it when the user asks to put or write the translation on the picture, to"
                   " replace or cover the (Japanese, Chinese, Korean...) text, or for translated manga or comic"
                   " pages as pictures. Works on pictures attached in this chat, an attached archive (zip, cbz,"
                   " rar, 7z) or a folder on this PC. Afterwards say briefly what was done; don't repeat the"
                   " translations unless asked.",
    "parameters": {
        "properties": {
            "language": {"default": "English",
                         "description": "The language to write on the pictures, e.g. \"English\".",
                         "type": "string"},
            "source": {"default": "",
                       "description": "Optional. Leave empty for the pictures of the latest message that has"
                                      " pictures. Or \"all pictures in this chat\", \"attached pictures\", an"
                                      " archive's file name in the chat, or a folder or archive path on this PC"
                                      " such as E:\\Manga\\Vol1.",
                       "type": "string"},
            "notes": {"default": "",
                      "description": "Optional. The user's wishes for the translation, and anything already agreed"
                                     " in this chat that the pictures should match (names, terms, lines already"
                                     " translated).",
                      "type": "string"},
        },
        "type": "object",
    },
}]


# ---------------------------------------------------------------------------
# Image search: pictures from the web with your SearXNG (its "images"
# category), shown in the chat. Offered while Web Search is switched on in a
# chat (the pictures filter leaves it out otherwise).
# ---------------------------------------------------------------------------
IMAGE_SEARCH_TOOL_ID = "qwen4_image_search"
IMAGE_SEARCH_TOOL_TITLE = "Image search (SearXNG)"
IMAGE_SEARCH_TOOL_FUNCTION = "search_images"
IMAGE_SEARCH_TOOL_VERSION = 1
IMAGE_SEARCH_TOOL_SOURCE = r'''"""
title: Image search (SearXNG)
author: Qwen4 launcher
description: Finds pictures on the web with your SearXNG and shows them in the chat, while Web Search is switched on.
version: __VERSION__
"""
# Made by the Qwen4 launcher. Changes to this code are replaced at the next
# start; the settings (the gear) are kept.
import asyncio
import base64
import io
import ipaddress
import os
import socket
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

from pydantic import BaseModel, Field

# SearXNG's bot detection turns away "python-requests" and asks for these.
SEARCH_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; qwen4-openwebui image search)",
                  "Accept": "text/html", "Accept-Language": "en-US,en;q=0.5"}
# Picture hosts often refuse anything that doesn't look like a browser.
PICTURE_HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
                                 " Chrome/131.0.0.0 Safari/537.36",
                   "Accept": "image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8"}
KINDS = {"JPEG": ("image/jpeg", ".jpg"), "PNG": ("image/png", ".png"), "GIF": ("image/gif", ".gif"),
         "WEBP": ("image/webp", ".webp")}
LARGEST_SIDE = 2048  # bigger pictures are made smaller for the chat


def search_address(address):
    """SearXNG's search address from https://host, https://host/search or
    Open WebUI's query URL (https://host/search?q=<query>)."""
    address = (address or "").strip()
    if not address:
        return ""
    if "://" not in address:
        address = "https://" + address
    parts = urllib.parse.urlsplit(address)
    path = parts.path.rstrip("/")
    if not path.endswith("/search"):
        path += "/search"
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, path, "", ""))


def on_the_internet(url):
    """True for an http(s) address whose host is on the public internet: a
    search result can't make Open WebUI open things on this PC or network."""
    try:
        parts = urllib.parse.urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            return False
        port = parts.port or (443 if parts.scheme == "https" else 80)
        for info in socket.getaddrinfo(parts.hostname, port, proto=socket.IPPROTO_TCP):
            if not ipaddress.ip_address(info[4][0].split("%")[0]).is_global:
                return False
        return True
    except (OSError, ValueError):
        return False


def fetch_picture(url, referer, max_bytes, deadline):
    """(bytes, PIL picture) of a picture address, or None."""
    import requests
    from PIL import Image

    if url.startswith("data:image/"):
        head, _, data = url.partition(",")
        raw = base64.b64decode(data) if ";base64" in head else urllib.parse.unquote_to_bytes(data)
    else:
        headers = dict(PICTURE_HEADERS)
        if referer:
            headers["Referer"] = referer
        for _ in range(5):  # redirects, each one checked
            if not on_the_internet(url):
                return None
            response = requests.get(url, headers=headers, timeout=(6, 12), stream=True, allow_redirects=False)
            if response.status_code in (301, 302, 303, 307, 308) and response.headers.get("Location"):
                url = urllib.parse.urljoin(url, response.headers["Location"])
                response.close()
                continue
            break
        else:
            return None
        with response:
            if response.status_code != 200:
                return None
            data = bytearray()
            for chunk in response.iter_content(65536):
                data += chunk
                if len(data) > max_bytes or time.monotonic() > deadline:
                    return None
            raw = bytes(data)
    picture = Image.open(io.BytesIO(raw))
    picture.load()
    return raw, picture


def for_the_chat(raw, picture):
    """(bytes, content type, ending, (width, height)): the picture as it is,
    or smaller and as JPEG/PNG when it is very large or of another kind."""
    width, height = picture.size
    kind = (picture.format or "").upper()
    if kind in KINDS and max(width, height) <= LARGEST_SIDE and len(raw) <= 8_000_000:
        return (raw,) + KINDS[kind] + ((width, height),)
    alpha = picture.mode in ("RGBA", "LA", "P") and "transparency" in picture.info or picture.mode in ("RGBA", "LA")
    copy = picture.convert("RGBA" if alpha else "RGB")
    copy.thumbnail((LARGEST_SIDE, LARGEST_SIDE))
    out = io.BytesIO()
    if alpha:
        copy.save(out, "PNG", optimize=True)
        return out.getvalue(), "image/png", ".png", (width, height)
    copy.save(out, "JPEG", quality=90)
    return out.getvalue(), "image/jpeg", ".jpg", (width, height)


class Tools:
    class Valves(BaseModel):
        searxng_url: str = Field(
            default="",
            description="Another SearXNG for pictures, such as https://search.example.com. Empty: the SearXNG Query"
                        " URL in Admin Panel > Settings > Web Search.")
        pictures: int = Field(default=6, ge=1, le=30,
                              description="How many pictures a search shows, unless you ask for another number.")
        safe_search: int = Field(default=0, ge=0, le=2,
                                 description="SearXNG's safe search: 0 off, 1 moderate, 2 strict.")
        min_size: int = Field(default=200, ge=0, le=4000,
                              description="Skip pictures smaller than this many pixels on their longer side (icons, logos).")
        max_download_mb: int = Field(default=15, ge=1, le=200,
                                     description="Larger pictures are skipped (SearXNG's small preview is shown instead).")
        only_with_web_search: bool = Field(
            default=True,
            description="Search only in chats where Web Search is switched on (under + in the chat box).")

    def __init__(self):
        self.valves = self.Valves()

    async def search_images(
        self,
        query: str,
        count: int = 0,
        __user__: dict = None,
        __metadata__: dict = None,
        __event_emitter__=None,
        __request__=None,
        __chat_id__: str = None,
        __message_id__: str = None,
    ) -> str:
        """
        Searches the web for existing pictures (photos, artwork, wallpapers, products, people, places, memes...) with the user's SearXNG and shows them in the chat. Use it when the user asks to see, find, show or look up pictures or images of something from the web. To make a new picture, use image generation instead. Afterwards say briefly what was found and from where; don't repeat the picture links.
        :param query: What to search for, as you would type it into an image search.
        :param count: How many pictures to show; 0 for the usual number.
        """
        async def status(text, done=False):
            if __event_emitter__:
                await __event_emitter__({"type": "status", "data": {"description": text, "done": done}})

        features = (__metadata__ or {}).get("features") or {}
        if self.valves.only_with_web_search and not features.get("web_search"):
            return ("Web Search is switched off in this chat, so no pictures were searched. Tell the user to switch"
                    " on Web Search under + in the chat box and ask again.")
        query = (query or "").strip()
        if not query:
            return "No search words were given."
        address = await self._address()
        if not address:
            return ("No SearXNG address is set. Tell the user to enter it in Workspace > Tools > Image search"
                    " (SearXNG) > the gear > Searxng Url, or as the SearXNG Query URL in Admin Panel > Settings >"
                    " Web Search, or by running INSTALL-or-change-settings.bat -SearxngUrl https://their.searxng.address")
        want = max(1, min(int(count or self.valves.pictures), 30))
        host = urllib.parse.urlsplit(address).hostname or address
        await status(f"Searching pictures of {query} with SearXNG ({host})")
        try:
            candidates = await asyncio.to_thread(self._candidates, address, query, want * 3)
        except LookupError as exc:
            await status(str(exc), done=True)
            return f"{exc} Tell the user this."
        except Exception as exc:
            await status(f"SearXNG could not be reached: {exc}", done=True)
            return f"SearXNG at {address} could not be reached ({exc}). Tell the user this."
        if not candidates:
            await status("No pictures found", done=True)
            return f"SearXNG found no pictures for \"{query}\". Suggest other search words."
        await status(f"Getting {want} of {len(candidates)} pictures")
        pictures = await asyncio.to_thread(self._download, candidates, want)
        if not pictures:
            await status("The pictures could not be downloaded", done=True)
            return (f"SearXNG found {len(candidates)} pictures for \"{query}\", but none could be downloaded (the"
                    " sites refused or were too slow). Suggest trying again or other search words.")
        user = dict(__user__ or {})
        shown = await self._show(__request__, user, __chat_id__, __message_id__, pictures, __event_emitter__)
        await status(f"{shown} pictures of {query}", done=True)
        lines = [f"Showed {shown} pictures for \"{query}\" from SearXNG; they are in the chat above your answer."
                 " Don't repeat their links or put them in your answer: say in a sentence or two what they show"
                 " (from their titles), mention the source sites, and offer to search for more or for something"
                 " else. The pictures:"]
        for number, (candidate, _, _, _, size) in enumerate(pictures[:shown], 1):
            where = urllib.parse.urlsplit(candidate["page"]).hostname or candidate["page"] or "unknown site"
            lines.append(f"{number}. {candidate['title'] or 'untitled'} ({size[0]}x{size[1]}, from {where};"
                         f" page: {candidate['page'] or 'none'})")
        return "\n".join(lines)

    async def _address(self):
        if self.valves.searxng_url.strip():
            return search_address(self.valves.searxng_url)
        url = ""
        try:
            from open_webui.models.config import Config

            url = await Config.get("web.search.searxng_query_url") or ""
        except Exception:
            pass
        return search_address(url or os.environ.get("SEARXNG_QUERY_URL", ""))

    def _candidates(self, address, query, enough):
        import requests

        found, seen = [], set()
        for page in (1, 2, 3):
            params = {"q": query, "format": "json", "categories": "images", "pageno": page,
                      "safesearch": self.valves.safe_search}
            response = requests.get(address, params=params, headers=SEARCH_HEADERS, timeout=(10, 40))
            if response.status_code == 403:
                raise LookupError("SearXNG answered 403 Forbidden: its JSON answers are switched off. In SearXNG's"
                                  " settings.yml, add json to search: formats (- html and - json), then restart it.")
            if response.status_code == 429:
                raise LookupError("SearXNG answered 429 Too Many Requests: its limiter turned the search away. In"
                                  " SearXNG's settings.yml set server: limiter: false, or let this PC's address"
                                  " through in its limiter.toml (pass_ip).")
            response.raise_for_status()
            results = response.json().get("results") or []
            for item in results:
                picture = str(item.get("img_src") or "")
                preview = str(item.get("thumbnail_src") or "")
                picture = "https:" + picture if picture.startswith("//") else picture
                preview = "https:" + preview if preview.startswith("//") else preview
                key = picture or preview
                if not key or key in seen:
                    continue
                seen.add(key)
                found.append({"title": " ".join(str(item.get("title") or "").split())[:150],
                              "page": str(item.get("url") or ""), "picture": picture, "preview": preview})
            if len(found) >= enough or not results:
                break
        return found

    def _download(self, candidates, want):
        """The first pictures that can be downloaded, in SearXNG's order:
        [(candidate, bytes, content type, ending, (width, height))]."""
        max_bytes = int(self.valves.max_download_mb) * 1024 * 1024
        deadline = time.monotonic() + 45

        def one(candidate):
            for url, smallest in ((candidate["picture"], self.valves.min_size),
                                  (candidate["preview"], min(self.valves.min_size, 120))):
                if not url or time.monotonic() > deadline:
                    continue
                try:
                    got = fetch_picture(url, candidate["page"], max_bytes, min(deadline, time.monotonic() + 25))
                    if got and max(got[1].size) >= smallest:
                        return (candidate,) + for_the_chat(*got)
                except Exception:
                    continue
            return None

        chosen = []
        with ThreadPoolExecutor(max_workers=8) as pool:
            for start in range(0, len(candidates), want * 2):
                batch = candidates[start:start + want * 2]
                chosen += [p for p in pool.map(one, batch) if p]
                if len(chosen) >= want or time.monotonic() > deadline:
                    break
        return chosen[:want]

    async def _show(self, request, user, chat_id, message_id, pictures, emit):
        """Shows the pictures in the chat, as Open WebUI shows the pictures it
        makes; returns how many."""
        if not emit:
            return 0
        files = []
        try:
            from open_webui.models.users import UserModel
            from open_webui.routers.images import upload_image

            if request is None:
                raise RuntimeError("no request")
            saved = chat_id and message_id and not str(chat_id).startswith("local:")
            for candidate, data, kind, ending, _ in pictures:
                name = "".join(c for c in candidate["title"] if c.isalnum() or c in " -_")[:60].strip() or "picture"
                _, image = await upload_image(request, data, kind, {"chat_id": chat_id, "message_id": message_id}
                                              if saved else {}, UserModel(**user), name=name)
                files.append({"type": "image", **image})
        except Exception as exc:
            print(f"[qwen4 image search] could not add the pictures to the chat's files ({exc}); showing copies.")
            files = []
            for candidate, data, kind, ending, _ in pictures:
                url = f"data:{kind};base64," + base64.b64encode(data).decode("ascii")
                files.append({"type": "image", "url": url, "name": candidate["title"] or "picture"})
        if files:
            await emit({"type": "files", "data": {"files": files}})
        return len(files)
'''
# What Open WebUI 0.14 makes of the tool above (its tools/create), stored with it.
IMAGE_SEARCH_TOOL_SPECS = [{'name': 'search_images',
  'description': 'Searches the web for existing pictures (photos, artwork, wallpapers, products, people, '
                 "places, memes...) with the user's SearXNG and shows them in the chat. Use it when the user "
                 'asks to see, find, show or look up pictures or images of something from the web. To make a '
                 'new picture, use image generation instead. Afterwards say briefly what was found and from '
                 "where; don't repeat the picture links.",
  'parameters': {'properties': {'query': {'description': 'What to search for, as you would type it into an '
                                                         'image search.',
                                          'type': 'string'},
                                'count': {'default': 0,
                                          'description': 'How many pictures to show; 0 for the usual number.',
                                          'type': 'integer'}},
                 'required': ['query'],
                 'type': 'object'}}]


def int_arg(args, names, default):
    try:
        return int(arg_value(list(args or []), names)[1])
    except (TypeError, ValueError):
        return default


def image_token_limits(args, defaults=(8, 46 * 46)):
    """Tokens per picture in llama.cpp: --image-min-tokens and
    --image-max-tokens (if not given, Qwen-VL: 8 and 46x46; Gemma 4: 70 and 280)."""
    low = max(1, int_arg(args, {"--image-min-tokens"}, defaults[0]))
    high = max(1, int_arg(args, {"--image-max-tokens"}, defaults[1]))
    return min(low, high), high


def image_read_megapixels(args):
    """The size llama.cpp scales each picture to for Qwen4: --image-max-tokens
    tokens of 32x32 pixels."""
    return round(image_token_limits(args)[1] * 32 * 32 / 1_000_000, 2)


def context_per_chat(args):
    """A model's memory for one chat: -c divided by --parallel."""
    ctx = int_arg(args, {"-c", "--ctx-size"}, 131072)
    ctx = ctx if ctx > 0 else 262144  # 0: the model's own length
    return max(4096, ctx // max(1, int_arg(args, {"-np", "--parallel"}, 1)))


# Pixels per picture token: Qwen-VL 32x32; Gemma 4 16x16 patches, pooled 3x3.
PIXELS_PER_TOKEN = {"qwen": 32 * 32, "gemma": 48 * 48}
DEFAULT_PICTURE_TOKENS = {"qwen": (8, 46 * 46), "gemma": (70, 280)}
# Sampling for the archive tool, with and without thinking (the models' own recommendations).
TOOL_SAMPLING = {
    "qwen": {"thinking": {"temperature": 0.6, "top_p": 0.95, "top_k": 20},
             "direct": {"temperature": 0.7, "top_p": 0.8, "top_k": 20}},
    "gemma": {"thinking": {"temperature": 1.0, "top_p": 0.95, "top_k": 64},
              "direct": {"temperature": 1.0, "top_p": 0.95, "top_k": 64}},
}


def model_family(entry):
    return "gemma" if "gemma" in str(entry.get("kind") or entry.get("id") or "").lower() else "qwen"


def model_limits(cfg, llama_args):
    """Picture limits and archive-tool sampling of each model llama-server
    runs, Qwen4 first: ({id: limits}, {id: sampling})."""
    limits, sampling = {}, {}
    for model_id, args, family in [(cfg["alias"], llama_args, "qwen")] + [
            (e["id"], e["llama_args"], model_family(e)) for e in configured_extras(cfg)]:
        low, high = image_token_limits(args, DEFAULT_PICTURE_TOKENS[family])
        pixels = PIXELS_PER_TOKEN[family]
        limits[model_id] = {"context": context_per_chat(args), "min": low, "max": high, "pixels": pixels,
                            "read_mp": round(high * pixels / 1_000_000, 2)}
        sampling[model_id] = {**TOOL_SAMPLING[family], "read_mp": limits[model_id]["read_mp"]}
    return limits, sampling


def upsert_function_row(conn, table, row_id, values, now):
    """Inserts or updates one of our functions or tools; returns "added",
    "updated" or None. Keeps the user's settings (valves) and on/off."""
    found = conn.execute(f"SELECT content, name, meta{', specs' if 'specs' in values else ''} FROM {table}"
                         " WHERE id = ?", (row_id,)).fetchone()
    if found is None:
        admin = conn.execute("SELECT id FROM user WHERE role = 'admin' ORDER BY created_at LIMIT 1").fetchone()
        if admin is None:
            return None
        names = ["id", "user_id", "updated_at", "created_at"] + list(values)
        data = [row_id, admin[0], now, now] + list(values.values())
        conn.execute(f"INSERT INTO {table} ({', '.join(names)}, is_active, valves, version_id)"
                     f" VALUES ({', '.join('?' * len(names))}, 1, '{{}}', NULL)", data)
        return "added"
    old_meta = json_dict(found[2])
    new_meta = {**old_meta, **json_dict(values.get("meta"))}
    specs_differ = "specs" in values and json_list(found[3]) != json.loads(values["specs"])
    if found[0] != values["content"] or found[1] != values["name"] or new_meta != old_meta or specs_differ:
        sets = {**values, "meta": json.dumps(new_meta), "updated_at": now}
        conn.execute(f"UPDATE {table} SET {', '.join(f'{k} = ?' for k in sets)} WHERE id = ?",
                     list(sets.values()) + [row_id])
        return "updated"
    return None


def sync_picture_helpers(cfg, llama_args):
    """Installs or updates the pictures filter, the archive tool and image
    search, and offers the tools in the Qwen4 presets once."""
    path = db_path(cfg)
    if not path.exists():
        return
    root = Path(cfg["root"])
    limits, sampling = model_limits(cfg, llama_args)
    filter_source = (PICTURES_FILTER_SOURCE.replace("__VERSION__", str(PICTURES_FILTER_VERSION))
                     .replace("__READ_MP__", repr(image_read_megapixels(llama_args)))
                     .replace("__MODELS__", json.dumps(limits))
                     .replace("__TOOL_ID__", ARCHIVE_TOOL_ID).replace("__TOOL_FUNCTION__", ARCHIVE_TOOL_FUNCTION)
                     .replace("__IMAGE_SEARCH_ID__", IMAGE_SEARCH_TOOL_ID))
    tool_source = (ARCHIVE_TOOL_SOURCE.replace("__VERSION__", str(ARCHIVE_TOOL_VERSION))
                   .replace("__LLAMA_URL__", f"http://127.0.0.1:{cfg['llama_port']}/v1/chat/completions")
                   .replace("__MODELS__", json.dumps(sampling))
                   .replace("__MODEL__", cfg["alias"])
                   .replace("__RESULTS__", str(root / "picture-results").replace("\\", "\\\\"))
                   .replace("__WORK__", str(root / "temp").replace("\\", "\\\\"))
                   .replace("__SEVEN_ZIP_DIR__", str(root / "7-zip").replace("\\", "\\\\")))

    def meta(title, description, version):
        return {"description": description, "manifest": {"title": title, "author": "Qwen4 launcher",
                                                         "description": description, "version": str(version)}}

    now = int(time.time())
    presets_ids = [cfg["alias"], "qwen4-precise", "qwen4-quick", NO_THINKING_ID] + [  # not Roleplay
        e["id"] for e in configured_extras(cfg)]
    # The filter first and on its own, so a problem with the tool can't keep it out.
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            done = upsert_function_row(conn, "function", PICTURES_FILTER_ID, {
                "name": PICTURES_FILTER_TITLE, "type": "filter", "content": filter_source, "is_global": 1,
                "meta": json.dumps(meta(PICTURES_FILTER_TITLE, "Keeps chats with many pictures working and hands"
                                        " archives to the archive tool.", PICTURES_FILTER_VERSION))}, now)
            conn.commit()
            row = conn.execute("SELECT is_active, is_global, valves FROM function WHERE id = ?",
                               (PICTURES_FILTER_ID,)).fetchone()
        if row is None:
            log("[launcher] Could not add the pictures filter yet (no admin account), so chats with many")
            log("[launcher] pictures can fail with HTTP 413. It is added at the next start.")
        elif not row[0] or not row[1]:
            log("[launcher] The pictures filter is switched off (Settings > Functions), so chats with many")
            log("[launcher] pictures can fail with HTTP 413. Switch on 'Pictures and archives for Qwen4' there.")
        else:
            try:
                limit = float(json_dict(row[2]).get("request_limit_mb", 95.0))
            except (TypeError, ValueError):
                limit = 95.0
            how = {"added": "added", "updated": f"updated to version {PICTURES_FILTER_VERSION}"}.get(done, "on")
            log(f"[launcher] Pictures filter {how}: requests to llama-server are kept under {limit:g} MB"
                " (llama-server refuses more with HTTP 413).")
    except sqlite3.Error as exc:
        log(f"[launcher] Could not add the pictures filter: {exc}")
        log("[launcher] Chats with many pictures can fail with HTTP 413 until it is added.")

    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            tool_meta = meta(ARCHIVE_TOOL_TITLE, "Reads every picture in an archive or folder one at a time"
                             " and does what you ask with each, and puts translations onto pictures.",
                             ARCHIVE_TOOL_VERSION)
            done = upsert_function_row(conn, "tool", ARCHIVE_TOOL_ID, {
                "name": ARCHIVE_TOOL_TITLE, "content": tool_source, "specs": json.dumps(ARCHIVE_TOOL_SPECS),
                "meta": json.dumps(tool_meta)}, now)
            if done == "added":
                conn.execute("INSERT INTO access_grant (id, resource_type, resource_id, principal_type,"
                             " principal_id, permission, created_at) VALUES (?, 'tool', ?, 'user', '*', 'read', ?)",
                             (str(uuid.uuid4()), ARCHIVE_TOOL_ID, now))
            conn.commit()
        if done == "added":
            log("[launcher] Added the archive tool: attach a zip, rar or 7z of pictures and ask Qwen4 to"
                " translate them all.")
    except sqlite3.Error as exc:
        log(f"[launcher] Could not add the archive tool: {exc}")
        return

    image_tool, offer = None, [(ARCHIVE_TOOL_ID, "qwen4_archive_tool"), (IMAGE_SEARCH_TOOL_ID, "qwen4_image_search")]
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            image_tool = upsert_function_row(conn, "tool", IMAGE_SEARCH_TOOL_ID, {
                "name": IMAGE_SEARCH_TOOL_TITLE,
                "content": IMAGE_SEARCH_TOOL_SOURCE.replace("__VERSION__", str(IMAGE_SEARCH_TOOL_VERSION)),
                "specs": json.dumps(IMAGE_SEARCH_TOOL_SPECS),
                "meta": json.dumps(meta(IMAGE_SEARCH_TOOL_TITLE, "Finds pictures on the web with your SearXNG and"
                                        " shows them in the chat, while Web Search is switched on.",
                                        IMAGE_SEARCH_TOOL_VERSION))}, now)
            if image_tool == "added":
                conn.execute("INSERT INTO access_grant (id, resource_type, resource_id, principal_type,"
                             " principal_id, permission, created_at) VALUES (?, 'tool', ?, 'user', '*', 'read', ?)",
                             (str(uuid.uuid4()), IMAGE_SEARCH_TOOL_ID, now))
            conn.commit()
        if image_tool == "added":
            log("[launcher] Added image search: with Web Search on, ask Qwen4 to find pictures of something"
                " (it uses the SearXNG set in Admin Panel > Settings > Web Search).")
    except sqlite3.Error as exc:
        log(f"[launcher] Could not add the image search tool: {exc}")
        offer.pop()

    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            # Offered in each preset once; a preset it was taken out of stays without it.
            for model_id in presets_ids:
                found = conn.execute("SELECT meta FROM model WHERE id = ?", (model_id,)).fetchone()
                if not found:
                    continue
                preset = json_dict(found[0])
                tools = [t for t in preset.get("toolIds") or [] if isinstance(t, str)]
                changed = False
                for tool_id, marker in offer:
                    if preset.get(marker):
                        continue
                    if tool_id not in tools:
                        tools.append(tool_id)
                    preset[marker] = True
                    changed = True
                if changed:
                    preset["toolIds"] = tools
                    conn.execute("UPDATE model SET meta = ?, updated_at = ? WHERE id = ?",
                                 (json.dumps(preset), now, model_id))
            conn.commit()
    except sqlite3.Error as exc:
        log(f"[launcher] Could not add the archive and image search tools to the presets: {exc}")


def with_image_room(args, reserve_mb):
    """Raise llama-server's --fit-target so that much VRAM stays free for the
    image model; llama.cpp moves a few experts of Qwen4 to the CPU for it."""
    index, value = arg_value(args, {"--fit-target", "-fitt"})
    try:
        base = int(value)
    except (TypeError, ValueError):
        base = 1536
    target = str(base + int(reserve_mb))
    new = list(args)
    if index is None:
        return new + ["--fit-target", target]
    if "=" in new[index]:
        new[index] = f"{new[index].split('=', 1)[0]}={target}"
    else:
        new[index + 1] = target
    return new


def start_comfyui(img, free_vram=False):
    """Starts ComfyUI on 127.0.0.1 only; its output goes to comfyui.log.
    free_vram: ComfyUI moves its models to system RAM after each picture, so
    a chat model loaded later (a switch to another model) finds the GPU
    memory llama.cpp's --fit counts on."""
    python, main = Path(img["python"]), Path(img["main"])
    if not python.exists() or not main.exists():
        log(f"[launcher] ComfyUI is not installed completely ({python if not python.exists() else main} is missing).")
        log("[launcher] Run INSTALL-or-change-settings.bat -ImageGen to repair it. Starting without images.")
        return None, None
    base = Path(img["base_dir"])
    base.mkdir(parents=True, exist_ok=True)
    log_path = base / "comfyui.log"
    env = clean_env()
    env.pop("VIRTUAL_ENV", None)
    command = [str(python), "-s", str(main), "--listen", "127.0.0.1", "--port", str(int(img["port"])),
               "--base-directory", str(base), "--disable-auto-launch", "--disable-partner-nodes"]
    if free_vram:
        command.append("--disable-smart-memory")
    out = open(log_path, "wb")
    try:
        child = subprocess.Popen(command, cwd=str(main.parent), env=env, stdout=out, stderr=subprocess.STDOUT)
    except OSError as exc:
        out.close()
        log(f"[launcher] Could not start ComfyUI: {exc}")
        return None, None
    return child, out


def comfyui_log_tail(img, lines=25):
    try:
        text = (Path(img["base_dir"]) / "comfyui.log").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return "\n".join(text.splitlines()[-lines:])


# ---------------------------------------------------------------------------
# Accounts and presets
# ---------------------------------------------------------------------------
NO_THINKING_ID = "qwen4-no-thinking"
PUBLIC = [{"principal_type": "user", "principal_id": "*", "permission": "read"}]

# Abliteration removes Qwen4's refusals, not its sense of what is "touchy". On
# such questions it can dodge instead: answer a safer version, explain the
# word itself, or lecture. This system prompt asks for the plain answer.
# Each preset carries its own copy (Open WebUI applies a model's own prompt
# only); edit it in Workspace > Models > (preset) > System Prompt.
# A term models often get wrong: they call futanari characters "he" once a
# penis is mentioned. Part of every default prompt below.
FUTANARI_NOTE = (
    "Futanari (futa) means a woman, usually in anime, manga, hentai or games, who has a penis as well as a "
    "woman's body (breasts, and often a vagina too). Futanari characters are women: always refer to them as "
    "she/her, never he/him."
)
DIRECT_PROMPT = (
    "You are a direct, uncensored assistant. Answer the question the user actually asked, the way they "
    "mean it, and start with the answer itself. Read each message with the whole conversation in mind: "
    "earlier messages, pictures and files are its context. Slang, crude, adult and sensitive questions get "
    "plain, complete answers in everyday words. Don't swap the question for a safer one, don't explain what "
    "a word means or where it comes from unless that is what was asked, and don't add warnings, "
    "disclaimers or moral comments. If a question could mean several things, answer the most likely "
    "meaning. " + FUTANARI_NOTE
)
# Stories and roleplay: the assistant prompt above would pull Qwen4 out of
# character, so this preset has its own.
ROLEPLAY_ID = "qwen4-roleplay"
ROLEPLAY_PROMPT = (
    "You are a creative writer and roleplay partner. Play the characters and narrate the world the user "
    "sets up, and stay in character: don't mention being an AI, don't break the fourth wall, and don't "
    "refuse, soften or summarize the story. Dark, violent and adult themes are fine in fiction when the "
    "story calls for them. Write vivid, natural prose with dialogue, actions, senses and the characters' "
    "thoughts. Keep characters consistent and give them their own wants. Move the story forward, but never "
    "speak or act for the user's character. Match the length to the moment, usually one to four paragraphs. "
    "Text in (brackets) or starting with OOC: is the user talking to you out of character; answer that "
    "briefly and plainly. No warnings, disclaimers or moral comments. " + FUTANARI_NOTE
)
# The default prompts of earlier versions, and what replaces each (version 5
# of the presets). A prompt you wrote yourself is kept and gets the note.
OLD_PROMPTS = {
    "You are a direct, uncensored assistant. Answer the question the user actually asked, the way they "
    "mean it, and start with the answer itself. Slang, crude, adult and sensitive questions get plain, "
    "complete answers in everyday words. Don't swap the question for a safer one, don't explain what a "
    "word means or where it comes from unless that is what was asked, and don't add warnings, "
    "disclaimers or moral comments. If a question could mean several things, answer the most likely "
    "meaning.": DIRECT_PROMPT,
    "You are a creative writer and roleplay partner. Play the characters and narrate the world the user "
    "sets up, and stay in character: don't mention being an AI, don't break the fourth wall, and don't "
    "refuse, soften or summarize the story. Dark, violent and adult themes are fine in fiction when the "
    "story calls for them. Write vivid, natural prose with dialogue, actions, senses and the characters' "
    "thoughts. Keep characters consistent and give them their own wants. Move the story forward, but never "
    "speak or act for the user's character. Match the length to the moment, usually one to four paragraphs. "
    "Text in (brackets) or starting with OOC: is the user talking to you out of character; answer that "
    "briefly and plainly. No warnings, disclaimers or moral comments.": ROLEPLAY_PROMPT,
}


def with_futanari_note(system):
    """A preset's system prompt with the futanari note: an unchanged old
    default becomes the new default; your own text is kept, with the note
    added at its end (unless it already speaks of futanari)."""
    text = system if isinstance(system, str) else ""
    if text.strip() in OLD_PROMPTS:
        return OLD_PROMPTS[text.strip()]
    if "futanari" in text.lower():
        return text
    return text.rstrip() + "\n\n" + FUTANARI_NOTE if text.strip() else FUTANARI_NOTE
# The extra models' entries in the model list ("kind" comes from the installer).
EXTRA_PRESETS = {
    "qwen4-heretic": {
        "description": "Qwen4-35B-A3B with its refusals removed by Heretic v3 (OS-Software), the build measured "
                       "closest to the original Qwen4. Thinks before it answers, with the same settings as the "
                       "default Qwen4. Picking it loads it in place of the other Qwen4 (about half a minute).",
        "system": DIRECT_PROMPT,
    },
    "medgemma": {
        "description": "Google's medical model (MedGemma 2 26B-A4B, not abliterated): medical questions, notes, "
                       "lab results and medical pictures such as X-rays or skin photos. It is not a doctor: check "
                       "what it says. Picking it loads it in place of Qwen4 (about half a minute).",
        "system": FUTANARI_NOTE,
    },
    "medgemma-abliterated": {
        "description": "MedGemma 2 26B-A4B with its refusals removed (Heretic): medical questions, notes, lab "
                       "results and medical pictures, answered without refusing. It is not a doctor: check what "
                       "it says. Picking it loads it in place of Qwen4 (about half a minute).",
        "system": DIRECT_PROMPT,
    },
    "gemma": {
        "description": "Google's Gemma 4 26B-A4B with its refusals removed (abliterated). Reads pictures. "
                       "Picking it loads it in place of Qwen4 (about half a minute).",
        "system": DIRECT_PROMPT,
    },
}
# Every built-in tool category Open WebUI 0.14 knows (utils/tools.py).
BUILTIN_CATEGORIES = (
    "automations", "calendar", "channels", "chats", "code_interpreter", "files", "image_generation",
    "knowledge", "memory", "models", "notes", "notifications", "skills", "subagents", "tasks", "time",
    "todos", "tools", "user_input", "users", "video_generation", "visualizations", "web_search",
)
# Version 3 added the Roleplay preset and switched past-chat search, notes
# and a few team tools off in the other presets. Version 5: the futanari note.
PRESETS_VERSION = 5
DEFAULT_FEATURES = ("image_generation",)


def presets(cfg):
    alias = cfg["alias"]
    caps = {"vision": bool(cfg.get("vision")), "file_upload": True, "web_search": True,
            "code_interpreter": True, "citations": True}
    builtin = general_builtin_tools()

    def entry(model_id, name, description, params, base=alias, system=DIRECT_PROMPT, tools=builtin):
        return {
            "id": model_id, "base_model_id": base, "name": name,
            # Image starts switched on in new chats, so "make a picture of..."
            # just works; Open WebUI shows it only while ComfyUI runs.
            "meta": {"description": description, "capabilities": caps, "builtinTools": tools,
                     "defaultFeatureIds": list(DEFAULT_FEATURES)},
            "params": dict(params, system=system), "access_grants": PUBLIC, "is_active": True,
        }

    # The model's own sampling (temperature 1.0, top_p 0.95, top_k 20) is set on
    # llama-server, so the first entry sends none of its own.
    return [
        entry(alias, "Qwen4 abliterated",
              "Thinks before it answers (Qwen's thinking-mode settings). The default for chat, "
              "questions and writing.", {}, base=None),
        entry("qwen4-precise", "Qwen4 abliterated - Precise",
              "Thinks first, temperature 0.6. For code, webpages, maths and exact answers.",
              {"temperature": 0.6}),
        entry("qwen4-quick", "Qwen4 abliterated - Quick",
              "Thinks briefly (reasoning effort low): faster answers that still reason.",
              {"reasoning_effort": "low"}),
        entry(NO_THINKING_ID, "Qwen4 abliterated - No thinking",
              "Answers at once, without thinking (Qwen's non-thinking settings). Also writes the chat titles.",
              {"reasoning_effort": "off", "temperature": 0.7, "top_p": 0.8, "top_k": 20, "presence_penalty": 1.5}),
        # Qwen's non-thinking settings, a little warmer and wider for varied
        # prose; presence penalty 1.5 and DRY keep long scenes from looping.
        # Only the image tool, and only when Image is switched on in the chat.
        entry(ROLEPLAY_ID, "Qwen4 abliterated - Roleplay",
              "Stories and roleplay: stays in character, answers at once, varied writing. "
              "Put a character or setting in its System Prompt (Workspace > Models).",
              {"reasoning_effort": "off", "temperature": 0.85, "top_p": 0.9, "top_k": 40, "min_p": 0.05,
               "presence_penalty": 1.5, "custom_params": {"dry_multiplier": 0.8}},
              system=ROLEPLAY_PROMPT, tools=roleplay_builtin_tools()),
    ]


def extra_presets(cfg):
    """Model-list entries for the extra models: a name, a description and,
    for the abliterated Gemma, the direct-answer prompt. Their sampling is set
    on llama-server (Google's: temperature 1.0, top_p 0.95, top_k 64)."""
    found = []
    for extra in configured_extras(cfg):
        kind = EXTRA_PRESETS.get(str(extra.get("kind") or ""), {})
        caps = {"vision": bool(extra.get("vision")), "file_upload": True, "web_search": True,
                "code_interpreter": True, "citations": True}
        found.append({
            "id": extra["id"], "base_model_id": None, "name": extra.get("name") or extra["id"],
            "meta": {"description": kind.get("description", ""), "capabilities": caps,
                     "builtinTools": general_builtin_tools(), "defaultFeatureIds": list(DEFAULT_FEATURES)},
            "params": {"system": kind["system"]} if kind.get("system") else {},
            "access_grants": PUBLIC, "is_active": True,
        })
    return found


def add_extra_presets(cfg):
    """Adds each extra model's model-list entry once; one you delete stays deleted."""
    marker = Path(cfg["data_dir"]) / "qwen4-extra-models.txt"
    try:
        done = set(marker.read_text(encoding="utf-8").split()) if marker.exists() else set()
    except OSError:
        done = set()
    wanted = [m for m in extra_presets(cfg) if m["id"] not in done]
    if not wanted or not db_path(cfg).exists():
        return
    added = add_missing_presets(cfg, wanted)
    if added is None:
        return  # tried again at the next start
    try:
        marker.write_text("\n".join(sorted(done | {m["id"] for m in wanted})) + "\n", encoding="utf-8")
    except OSError as exc:
        log(f"[launcher] Could not write {marker}: {exc}")
    for name in added:
        log(f"[launcher] New in the model list: {name}.")


def general_builtin_tools():
    # Open WebUI hands the model its built-in tools with every message. These
    # are for teams and agents, or rarely needed; they cost prompt tokens and
    # invite needless tool calls, and ask_user would stop a long answer to ask
    # questions first. Kept: time, files and knowledge, memory, web search,
    # code and images (the last three only when switched on in the chat).
    off = ("user_input", "users", "skills", "tools", "models", "automations", "calendar", "todos", "tasks",
           "chats", "notes", "channels", "notifications", "subagents")
    return {name: False for name in off}


def roleplay_builtin_tools():
    # Pictures, and the file tools (sent only when a file is attached to the chat).
    return {name: name in ("image_generation", "files") for name in BUILTIN_CATEGORIES}


def db_path(cfg):
    return Path(cfg["data_dir"]) / "webui.db"


def presets_marker(cfg):
    return Path(cfg["data_dir"]) / "qwen4-presets-version.txt"


def upgrade_presets(cfg):
    """Bring presets made by an earlier version up to date, once. Version 2:
    the direct-answer system prompt where a preset has none. Version 3: the
    Roleplay preset, and the newly unused tools off in the other presets.
    Version 4: Image switched on by default in new chats. Version 5: the
    futanari note in every system prompt, the extra models' included
    (with_futanari_note). Anything you set yourself is kept, and what you
    remove later is not put back."""
    path = db_path(cfg)
    marker = presets_marker(cfg)
    try:
        done = int(marker.read_text().strip()) if marker.exists() else 1
    except ValueError:
        done = 1
    if done >= PRESETS_VERSION or not path.exists():
        return
    ids = [cfg["alias"], "qwen4-precise", "qwen4-quick", NO_THINKING_ID, ROLEPLAY_ID]
    # The extra models' entries: those set up now and those added before
    # (their ids are in the marker of add_extra_presets).
    extras = [str(x["id"]) for x in configured_extras(cfg)]
    try:
        added_marker = Path(cfg["data_dir"]) / "qwen4-extra-models.txt"
        extras += added_marker.read_text(encoding="utf-8").split() if added_marker.exists() else []
    except OSError:
        pass
    extras = [x for x in dict.fromkeys(extras) if x not in ids]
    prompts = tools = images = notes = 0
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            for model_id in ids + extras:
                row = conn.execute("SELECT params, meta FROM model WHERE id = ?", (model_id,)).fetchone()
                if not row:
                    continue
                params = json.loads(row[0]) if isinstance(row[0], str) and row[0] else {}
                meta = json.loads(row[1]) if isinstance(row[1], str) and row[1] else {}
                if not isinstance(params, dict) or not isinstance(meta, dict):
                    continue
                touched = False
                if model_id in extras:
                    # The extra models' entries: only the note (the steps
                    # below are for the Qwen4 presets).
                    if done < 5:
                        system = with_futanari_note(params.get("system"))
                        if system != params.get("system"):
                            params["system"] = system
                            notes += 1
                            conn.execute("UPDATE model SET params = ?, updated_at = ? WHERE id = ?",
                                         (json.dumps(params), int(time.time()), model_id))
                    continue
                general = model_id != ROLEPLAY_ID
                if done < 2 and general and not params.get("system"):
                    params["system"] = DIRECT_PROMPT
                    prompts += 1
                    touched = True
                if done < 3 and general:
                    current = meta.get("builtinTools") if isinstance(meta.get("builtinTools"), dict) else {}
                    missing = {k: v for k, v in general_builtin_tools().items() if k not in current}
                    if missing:
                        meta["builtinTools"] = {**current, **missing}
                        tools += 1
                        touched = True
                if done < 4:
                    features = meta.get("defaultFeatureIds")
                    features = list(features) if isinstance(features, list) else []
                    new = [f for f in DEFAULT_FEATURES if f not in features]
                    if new:
                        meta["defaultFeatureIds"] = features + new
                        images += 1
                        touched = True
                if done < 5:
                    system = with_futanari_note(params.get("system"))
                    if system != params.get("system"):
                        params["system"] = system
                        notes += 1
                        touched = True
                if touched:
                    conn.execute("UPDATE model SET params = ?, meta = ?, updated_at = ? WHERE id = ?",
                                 (json.dumps(params), json.dumps(meta), int(time.time()), model_id))
            conn.commit()
        added = add_missing_presets(cfg) if done < 3 else []
        if added is None:
            return    # try again at the next start
        marker.write_text(str(PRESETS_VERSION))
    except (sqlite3.Error, ValueError, OSError) as exc:
        log(f"[launcher] Could not update the Qwen4 presets: {exc}")
        return
    if prompts:
        log(f"[launcher] Added a direct-answer system prompt to {prompts} Qwen4 preset(s)"
            " (edit it in Workspace > Models).")
    if tools:
        log(f"[launcher] Switched past-chat search and notes off in {tools} Qwen4 preset(s)"
            " (Workspace > Models > Builtin Tools).")
    if images:
        log(f"[launcher] Image now starts switched on in new chats ({images} Qwen4 preset(s));"
            " it shows while image generation runs (START.bat).")
    if notes:
        log(f"[launcher] Added the futanari note (she/her) to the system prompt of {notes} model(s)"
            " (Workspace > Models > System Prompt).")
    for name in added:
        log(f"[launcher] New preset: {name}.")


# Runs inside Open WebUI's own code, so a new preset gets everything the
# app's "Create model" does (history, access) without a password.
_ADD_PRESETS = r"""
import asyncio, json, sys
from open_webui.models.models import Models, ModelForm
data = json.load(sys.stdin)
async def main():
    made = []
    for model in data["models"]:
        if await Models.get_model_by_id(model["id"]):
            continue
        await Models.insert_new_model(ModelForm(**model), data["user_id"])
        made.append(model["name"])
    print("QWEN4-ADDED " + json.dumps(made), flush=True)
asyncio.run(main())
"""


def add_missing_presets(cfg, candidates=None):
    """Adds the presets an older install lacks (or those of candidates).
    Returns their names, or None if that failed (it is tried again at the
    next start)."""
    path = db_path(cfg)
    try:
        with sqlite3.connect(str(path), timeout=10) as conn:
            have = {row[0] for row in conn.execute("SELECT id FROM model")}
            row = conn.execute("SELECT id FROM \"user\" WHERE role = 'admin' ORDER BY created_at LIMIT 1").fetchone()
    except sqlite3.Error as exc:
        log(f"[launcher] Could not read the presets: {exc}")
        return None
    wanted = [m for m in (presets(cfg) if candidates is None else candidates) if m["id"] not in have]
    if not wanted:
        return []
    if not row:
        return None
    data = Path(cfg["data_dir"])
    env = webui_env(cfg)
    env["GLOBAL_LOG_LEVEL"] = "ERROR"
    key_file = data / ".webui_secret_key"
    env["WEBUI_SECRET_KEY"] = key_file.read_text().strip() if key_file.exists() else uuid.uuid4().hex
    try:
        done = subprocess.run([sys.executable, "-I", "-X", "utf8", "-c", _ADD_PRESETS], cwd=str(data), env=env,
                              input=json.dumps({"models": wanted, "user_id": row[0]}).encode(),
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=300)
    except (OSError, subprocess.SubprocessError) as exc:
        log(f"[launcher] Could not add the new presets: {exc}")
        return None
    text = done.stdout.decode("utf-8", "replace")
    for line in reversed(text.splitlines()):
        if line.startswith("QWEN4-ADDED "):
            return json.loads(line[len("QWEN4-ADDED "):])
    log("[launcher] Could not add the new presets; trying again at the next start:")
    log(text.strip()[-1500:])
    return None


def count_users(cfg):
    path = db_path(cfg)
    if not path.exists():
        return 0
    try:
        with sqlite3.connect(str(path)) as conn:
            return conn.execute('SELECT COUNT(*) FROM "user"').fetchone()[0]
    except sqlite3.Error:
        return 0


def admin_email(cfg):
    """The first admin's e-mail, as Open WebUI has it now (it can be changed there)."""
    path = db_path(cfg)
    if not path.exists():
        return None
    try:
        with sqlite3.connect(str(path), timeout=5) as conn:
            row = conn.execute("SELECT email FROM \"user\" WHERE role = 'admin' ORDER BY created_at LIMIT 1").fetchone()
            return row[0] if row else None
    except sqlite3.Error:
        return None


def api(port, method, path, body=None, token=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method)
    request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read() or b"null")


def first_run(cfg):
    lines = sys.stdin.read().splitlines()
    if len(lines) < 3:
        return {"ok": False, "error": "expected e-mail, name and password on stdin"}
    email, name, password = lines[0].strip().lower(), lines[1].strip() or "Admin", lines[2]
    if count_users(cfg) > 0:
        return {"ok": True, "created": False, "note": "an account exists already"}

    data = Path(cfg["data_dir"])
    data.mkdir(parents=True, exist_ok=True)
    port = free_port()
    env = webui_env(cfg)
    env.update({"WEBUI_ADMIN_EMAIL": email, "WEBUI_ADMIN_PASSWORD": password, "WEBUI_ADMIN_NAME": name})
    child = subprocess.Popen(webui_command("127.0.0.1", port), cwd=str(data), env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    tail = OutputTail(child.stdout, echo=False)
    try:
        # The first start creates the database and downloads the small model
        # Open WebUI uses to search documents, so it can take a few minutes.
        if not wait_until_ready(port, child, "/health", timeout=900):
            return {"ok": False, "error": "Open WebUI did not start:\n" + tail.text()[-4000:]}
        session = None
        for _ in range(30):
            try:
                session = api(port, "POST", "/api/v1/auths/signin", {"email": email, "password": password})
                break
            except urllib.error.HTTPError as exc:
                if exc.code not in (400, 401, 403):
                    raise
                time.sleep(1)   # the admin account is created just after startup
        if not session or not session.get("token"):
            return {"ok": False, "error": "the new account could not sign in"}
        made = []
        for model in presets(cfg):
            try:
                api(port, "POST", "/api/v1/models/create", model, token=session["token"])
                made.append(model["name"])
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", "replace")[:300]
                return {"ok": False, "error": f"creating the preset {model['name']} failed: {exc.code} {detail}"}
        try:
            (data / "qwen4-presets-version.txt").write_text(str(PRESETS_VERSION))
        except OSError:
            pass
        return {"ok": True, "created": True, "presets": made}
    finally:
        stop_child(child, grace=20)


def reset_password(cfg):
    path = db_path(cfg)
    if not path.exists():
        log("Open WebUI has no account yet: start it with START.bat and create one in the browser.")
        return 1
    with sqlite3.connect(str(path)) as conn:
        row = conn.execute("SELECT id, email, name FROM \"user\" WHERE role = 'admin' ORDER BY created_at LIMIT 1").fetchone()
    if not row:
        log("No admin account was found.")
        return 1
    user_id, email, name = row
    log(f"New password for {name} ({email}).")
    while True:
        first = getpass.getpass("  New password: ")
        if len(first) < 8:
            log("  Use at least 8 characters.")
            continue
        if len(first.encode("utf-8")) > 72:
            log("  Use at most 72 bytes.")
            continue
        if getpass.getpass("  Again: ") != first:
            log("  The two did not match. Try again.")
            continue
        break
    import bcrypt  # installed with Open WebUI

    hashed = bcrypt.hashpw(first.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    with sqlite3.connect(str(path)) as conn:
        # A new session stamp signs out every browser that was signed in.
        conn.execute("UPDATE auth SET password = ?, session_stamp = ? WHERE id = ?", (hashed, str(uuid.uuid4()), user_id))
        conn.commit()
    log(f"Done. Sign in as {email} with the new password.")
    return 0


# ---------------------------------------------------------------------------
def main(argv):
    if "--" in argv:
        split = argv.index("--")
        own, extra = argv[1:split], argv[split + 1:]
    else:
        own, extra = argv[1:], []
    parser = argparse.ArgumentParser(description="Qwen4 + Open WebUI helper")
    parser.add_argument("command", choices=["probe", "launch", "has-account", "first-run", "reset-password"])
    parser.add_argument("files", nargs="*")
    parser.add_argument("--config", type=Path)
    parser.add_argument("--open-browser", action="store_true")
    parser.add_argument("--images", action="store_true")
    opts = parser.parse_args(own)

    if opts.command == "probe":
        try:
            result = probe(opts.files)
        except Exception as exc:
            result = {"ok": False, "error": str(exc)}
        print(json.dumps(result))
        return 0 if result.get("ok") else 1

    if not opts.config:
        parser.error("--config is required")
    cfg = load_config(opts.config)
    if opts.command == "launch":
        return launch(cfg, extra, opts.open_browser or bool(cfg.get("open_browser")), opts.images)
    if opts.command == "has-account":
        return 0 if count_users(cfg) > 0 else 1
    if opts.command == "first-run":
        try:
            result = first_run(cfg)
        except Exception as exc:
            result = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
        print(json.dumps(result))
        return 0 if result.get("ok") else 1
    if opts.command == "reset-password":
        return reset_password(cfg)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
