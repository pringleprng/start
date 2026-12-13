"""Password gate that puts TextGen on your local network (textgen-5090).

TextGen itself stays on 127.0.0.1 (port 7861). This small server listens on
the network (port 7860 by default), asks for a password, and passes every
request of a signed-in browser straight through to TextGen, including the
streaming replies. Tick "Remember me" on the sign-in page and the browser
keeps a signed cookie for a year, so it goes straight in next time. Only a
salted PBKDF2 hash of the password is stored, never the password itself.

The OpenAI-compatible API is served on the same port under /v1. With
"open_api" on it needs no password (for apps such as SillyTavern or Open
WebUI on other PCs); loading and unloading models still does.

It can also run a standalone llama.cpp llama-server instead of TextGen
(--llama-server), with the same password, cookie and open API.

It uses only the Python standard library and runs on the Python bundled with
TextGen. Usage:

  lan_gate.py --config user_data/lan-gate.json --set-password
  lan_gate.py --config user_data/lan-gate.json --init --listen-host 0.0.0.0 --listen-port 7860 --open-api on
  lan_gate.py --config user_data/lan-gate.json --app <textgen>/app -- [TextGen flags]
  lan_gate.py --config user_data/lan-gate.json --llama-server <dir>/llama-server.exe -- [llama-server flags]
"""

import argparse
import getpass
import hashlib
import hmac
import html
import http.client
import ipaddress
import json
import os
import re
import secrets
import shlex
import socket
import socketserver
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

COOKIE_NAME = "tg5090_auth"
PREFIX = "/__tg5090"
PBKDF2_ITERATIONS = 600_000
HOP_BY_HOP = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "proxy-connection", "te", "trailer", "trailers", "transfer-encoding", "upgrade",
}
NOT_FORWARDED = HOP_BY_HOP | {"content-length", "expect"}
DEFAULTS = {
    "listen_host": "0.0.0.0",
    "listen_port": 7860,
    "upstream_port": 7861,
    "remember_days": 365,
    "session_days": 7,
    "api_port": 5000,
    "open_api": False,
}
API_PREFIX = "/v1"
# Changing the loaded model stays behind the password even with the open API.
ADMIN_API_PATHS = ("/v1/internal/model/load", "/v1/internal/model/unload",
                   "/v1/internal/lora/load", "/v1/internal/lora/unload")
# TextGen flags that would bypass the gate or clash with it.
BLOCKED_FLAGS = {"--listen", "--share", "--public-api", "--listen-port", "--listen-host", "--auto-launch",
                 "--gradio-auth", "--gradio-auth-path", "--api-port"}
# In CMD_FLAGS.txt (read by TextGen itself) these would expose it without the password.
UNSAFE_CMD_FLAGS = {"--listen", "--share", "--public-api"}
FLAGS_WITH_VALUE = {"--listen-port", "--listen-host", "--gradio-auth", "--gradio-auth-path", "--api-port"}
# llama-server flags the gate sets itself (all take a value).
LLAMA_BLOCKED_FLAGS = {"--host", "--port", "--api-prefix", "--ssl-key-file", "--ssl-cert-file"}
# Signs that llama-server ran out of GPU memory while loading.
OOM_MARKERS = ("out of memory", "failed to allocate", "unable to allocate", "cudamalloc failed")


def log(message):
    """Print a console line; a closed console must never stop the gate."""
    try:
        print(message, flush=True)
    except (OSError, ValueError):
        pass


# ---------------------------------------------------------------------------
# Config and password
# ---------------------------------------------------------------------------
def load_config(path):
    cfg = dict(DEFAULTS)
    if path.exists():
        cfg.update(json.loads(path.read_text(encoding="utf-8-sig")))
    return cfg


def save_config(path, cfg):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def hash_password(password, salt_hex=None, iterations=PBKDF2_ITERATIONS):
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return {"algo": "pbkdf2_sha256", "iterations": iterations, "salt": salt.hex(), "hash": digest.hex()}


def check_password(cfg, password):
    stored = cfg.get("password")
    if not stored:
        return False
    candidate = hash_password(password, stored["salt"], int(stored["iterations"]))
    return hmac.compare_digest(candidate["hash"], stored["hash"])


def set_password(cfg, password):
    cfg["password"] = hash_password(password)
    # A new secret signs out every remembered browser.
    cfg["secret"] = secrets.token_hex(32)
    return cfg


def prompt_new_password():
    print()
    print("  Choose the password for TextGen on your network.")
    print("  Every browser asks for it once; tick 'Remember me' to skip it after that.")
    while True:
        first = getpass.getpass("  New password: ")
        if len(first) < 6:
            print("  Please use at least 6 characters.")
            continue
        second = getpass.getpass("  Repeat it:    ")
        if first != second:
            print("  The two entries differ, try again.")
            continue
        return first


class LiveConfig:
    """The gate's settings, re-read when the file changes, so a new password
    from SET-PASSWORD.bat works at once without restarting TextGen."""

    def __init__(self, path, cfg):
        self.path = path
        self.cfg = cfg
        self.mtime = self._mtime()
        self.checked = time.time()
        self.lock = threading.Lock()

    def _mtime(self):
        try:
            return self.path.stat().st_mtime_ns
        except OSError:
            return None

    def get(self):
        if time.time() - self.checked < 2:
            return self.cfg
        with self.lock:
            self.checked = time.time()
            mtime = self._mtime()
            if mtime is not None and mtime != self.mtime:
                self.mtime = mtime
                try:
                    fresh = load_config(self.path)
                except (OSError, ValueError):
                    return self.cfg  # half-written file; the next check retries
                if fresh.get("password") and fresh.get("secret"):
                    if fresh["secret"] != self.cfg.get("secret"):
                        log("[gate] The password was changed; every browser must sign in again.")
                    fresh["listen_host"], fresh["listen_port"] = self.cfg["listen_host"], self.cfg["listen_port"]
                    fresh["upstream_port"] = self.cfg["upstream_port"]
                    fresh["api_port"] = self.cfg["api_port"]
                    self.cfg = fresh
        return self.cfg


# ---------------------------------------------------------------------------
# Signed cookie
# ---------------------------------------------------------------------------
def make_token(secret, remember):
    issued = str(int(time.time()))
    flag = "1" if remember else "0"
    sig = hmac.new(bytes.fromhex(secret), f"v1|{issued}|{flag}".encode(), hashlib.sha256).hexdigest()
    return f"{issued}.{flag}.{sig}"


def token_valid(cfg, token):
    secret = cfg.get("secret")
    if not secret or not token:
        return False
    try:
        issued, flag, sig = token.split(".")
        issued_at = int(issued)
    except ValueError:
        return False
    expected = hmac.new(bytes.fromhex(secret), f"v1|{issued}|{flag}".encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return False
    max_age = (cfg["remember_days"] if flag == "1" else cfg["session_days"]) * 86400
    return 0 <= time.time() - issued_at <= max_age


def read_cookie(header, name):
    for part in (header or "").split(";"):
        key, _, value = part.strip().partition("=")
        if key == name:
            return value.strip().strip('"')
    return None


def strip_cookie(header, name):
    kept = [p.strip() for p in (header or "").split(";") if p.strip() and p.strip().partition("=")[0] != name]
    return "; ".join(kept)


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------
PAGE_STYLE = """
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
  background: #0f1115; color: #e6e6e6; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.card { width: min(92vw, 380px); background: #181b22; border: 1px solid #2a2f3a; border-radius: 14px; padding: 28px; }
h1 { margin: 0 0 4px; font-size: 22px; }
.sub { margin: 0 0 22px; color: #9aa3b2; font-size: 14px; }
label { display: block; font-size: 14px; color: #c3c9d4; }
input[type=password] { width: 100%; margin: 6px 0 16px; padding: 11px 12px; font-size: 16px; color: #fff;
  background: #0f1115; border: 1px solid #333a47; border-radius: 9px; outline: none; }
input[type=password]:focus { border-color: #6d8cff; }
.check { display: flex; gap: 10px; align-items: center; margin-bottom: 20px; cursor: pointer; user-select: none; }
.check input { width: 18px; height: 18px; accent-color: #6d8cff; }
button { width: 100%; padding: 11px; font-size: 16px; font-weight: 600; color: #fff; background: #4d6bff;
  border: 0; border-radius: 9px; cursor: pointer; }
button:hover { background: #5f7bff; }
.error { margin: 16px 0 0; color: #ff8a8a; font-size: 14px; }
.hidden-user { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
"""


def login_page(next_path, error="", remember=True, name="TextGen"):
    err = f'<p class="error">{html.escape(error)}</p>' if error else ""
    checked = " checked" if remember else ""
    name = html.escape(name)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name} - sign in</title><style>{PAGE_STYLE}</style></head>
<body><main class="card">
<h1>{name}</h1><p class="sub">RTX 5090 - sign in to continue</p>
<form method="post" action="{PREFIX}/login">
<input type="hidden" name="next" value="{html.escape(next_path, quote=True)}">
<input class="hidden-user" type="text" name="username" value="textgen" autocomplete="username" tabindex="-1" aria-hidden="true">
<label for="pw">Password</label>
<input id="pw" type="password" name="password" autocomplete="current-password" autofocus required>
<label class="check"><input type="checkbox" name="remember" value="1"{checked}> Remember me on this device</label>
<button type="submit">Sign in</button>
{err}
</form></main></body></html>"""


def starting_page(name="TextGen"):
    name = html.escape(name)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="3"><title>{name} is starting</title>
<style>{PAGE_STYLE}</style></head>
<body><main class="card"><h1>{name} is starting</h1>
<p class="sub">The model is loading onto the GPU. This page reloads by itself.</p>
</main></body></html>"""


def normalize_path(raw_path):
    """The request path as the server behind the gate will route it: decoded,
    with repeated and trailing slashes removed."""
    path = urllib.parse.unquote(urllib.parse.urlsplit(raw_path).path)
    path = re.sub(r"/+", "/", path)
    return path.rstrip("/") or "/"


def is_api_path(path):
    return path == API_PREFIX or path.startswith(API_PREFIX + "/")


def is_admin_api_path(path):
    low = path.lower()
    return any(low == p or low.startswith(p + "/") for p in ADMIN_API_PATHS)


def safe_next(value):
    """Only allow a local path, so the login page can never send anyone elsewhere."""
    value = value or "/"
    if (not value.startswith("/") or value.startswith("//") or value.startswith(PREFIX)
            or "\\" in value or any(ord(c) < 0x21 for c in value)):
        return "/"
    return value


# ---------------------------------------------------------------------------
# Login throttling
# ---------------------------------------------------------------------------
class Throttle:
    """After 5 wrong passwords from one address, wait 30 s, doubling up to 15 min."""

    def __init__(self):
        self.lock = threading.Lock()
        self.state = {}

    def blocked_for(self, ip):
        with self.lock:
            until = self.state.get(ip, (0, 0.0))[1]
            return max(0.0, until - time.time())

    def failed(self, ip):
        with self.lock:
            fails, _ = self.state.get(ip, (0, 0.0))
            fails += 1
            until = 0.0
            if fails >= 5:
                until = time.time() + min(900, 30 * 2 ** (fails - 5))
            self.state[ip] = (fails, until)

    def succeeded(self, ip):
        with self.lock:
            self.state.pop(ip, None)


# ---------------------------------------------------------------------------
# HTTP handler
# ---------------------------------------------------------------------------
class GateHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "TextGenGate"
    sys_version = ""
    timeout = 600  # idle keep-alive connections are closed after 10 minutes

    # Set on the class by run_gate().
    live = None
    throttle = None
    upstream_port = 7861
    api_port = None        # where /v1 goes: TextGen's API, or llama-server itself
    name = "TextGen"
    ready = None           # threading.Event, set once the model has loaded

    def log_message(self, fmt, *args):  # keep the console for the model server's own output
        pass

    def client_ip(self):
        return self.client_address[0]

    def signed_in(self):
        return token_valid(self.live.get(), read_cookie(self.headers.get("Cookie"), COOKIE_NAME))

    def api_open(self, path):
        return bool(self.live.get().get("open_api")) and not is_admin_api_path(path)

    # --- routing ----------------------------------------------------------
    def do_GET(self):
        raw = urllib.parse.urlsplit(self.path).path
        if raw == PREFIX + "/login":
            return self.handle_login_post() if self.command == "POST" else self.handle_login_page()
        if raw == PREFIX + "/logout":
            return self.handle_logout()
        path = normalize_path(self.path)
        if self.api_port and is_api_path(path):
            # The API: open to the network when "open_api" is on, otherwise
            # for signed-in browsers only.
            if self.signed_in() or self.api_open(path):
                return self.handle_proxy(self.api_port)
            return self.handle_denied()
        if not self.signed_in():
            return self.handle_denied()
        if self.ready is not None and not self.ready.is_set() and self.wants_html():
            self.discard_body()
            return self.send_small(503, starting_page(self.name), headers=[("Retry-After", "3")])
        if self.headers.get("Upgrade", "").lower() == "websocket":
            return self.handle_tunnel()
        return self.handle_proxy(self.upstream_port)

    do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_HEAD = do_GET

    # --- small responses ----------------------------------------------------
    def send_small(self, status, body, content_type="text/html; charset=utf-8", headers=()):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for key, value in headers:
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def discard_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1024 * 1024 or self.headers.get("Transfer-Encoding"):
            self.close_connection = True
            return
        if length:
            self.rfile.read(length)

    def wants_html(self):
        return self.command == "GET" and "text/html" in self.headers.get("Accept", "")

    def handle_denied(self):
        self.discard_body()
        if self.wants_html():
            target = PREFIX + "/login?next=" + urllib.parse.quote(self.path, safe="")
            self.send_small(303, "", headers=[("Location", target)])
        elif self.api_port and is_api_path(normalize_path(self.path)):
            if self.live.get().get("open_api"):
                msg = "Loading or unloading models needs the password: sign in at / in a browser."
            else:
                msg = "The API needs the password. Sign in at / in a browser, or turn the open API on (INSTALL.bat -OpenApi)."
            body = json.dumps({"error": {"message": msg, "type": "authentication_error", "code": 401}})
            self.send_small(401, body, "application/json")
        else:
            self.send_small(401, '{"error": "sign in at /"}', "application/json")

    def handle_login_page(self):
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        next_path = safe_next(query.get("next", ["/"])[0])
        if self.signed_in():
            return self.send_small(303, "", headers=[("Location", next_path)])
        self.send_small(200, login_page(next_path, name=self.name))

    def handle_login_post(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 8192 or self.headers.get("Transfer-Encoding"):
            self.close_connection = True
            return self.send_small(413, "Too large", "text/plain")
        form = urllib.parse.parse_qs(self.rfile.read(length).decode("utf-8", "replace"))
        password = form.get("password", [""])[0]
        remember = form.get("remember", [""])[0] == "1"
        next_path = safe_next(form.get("next", ["/"])[0])
        ip = self.client_ip()

        wait = self.throttle.blocked_for(ip)
        if wait > 0:
            msg = f"Too many wrong passwords. Try again in {int(wait) + 1} seconds."
            return self.send_small(429, login_page(next_path, msg, remember, self.name))

        cfg = self.live.get()
        if not check_password(cfg, password):
            self.throttle.failed(ip)
            log(f"[gate] wrong password from {ip}")
            time.sleep(1.0)
            return self.send_small(401, login_page(next_path, "Wrong password.", remember, self.name))

        self.throttle.succeeded(ip)
        cookie = f"{COOKIE_NAME}={make_token(cfg['secret'], remember)}; Path=/; HttpOnly; SameSite=Lax"
        if remember:
            cookie += f"; Max-Age={int(cfg['remember_days']) * 86400}"
        log(f"[gate] {ip} signed in{' (remembered on that device)' if remember else ''}")
        self.send_small(303, "", headers=[("Location", next_path), ("Set-Cookie", cookie)])

    def handle_logout(self):
        self.discard_body()
        cookie = f"{COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        self.send_small(303, "", headers=[("Location", PREFIX + "/login"), ("Set-Cookie", cookie)])

    def handle_upstream_down(self):
        self.close_connection = True
        if self.wants_html():
            self.send_small(503, starting_page(self.name), headers=[("Retry-After", "3")])
        else:
            body = json.dumps({"error": {"message": f"{self.name} is not running yet (the model may still be loading)",
                                         "type": "unavailable_error", "code": 503}})
            self.send_small(503, body, "application/json", headers=[("Retry-After", "3")])

    # --- forwarding -----------------------------------------------------
    def public_host(self):
        """The address the browser used, such as 192.168.1.20:7860."""
        host = self.headers.get("Host", "").strip()
        if not host:
            ip, port = self.connection.getsockname()[:2]
            host = f"{ip}:{port}"
        return host

    def forward_headers(self, port):
        """Headers for TextGen. TextGen's Gradio build and its API only accept
        requests whose Host is localhost or 127.0.0.1 (protection against DNS
        rebinding), so they are told the truth: this request comes from
        127.0.0.1. The browser's own address goes in X-Forwarded-Host, which
        Gradio uses to build its links."""
        headers = [("Host", f"127.0.0.1:{port}")]
        for key, value in self.headers.items():
            low = key.lower()
            if low in NOT_FORWARDED or low == "host" or low.startswith("x-forwarded-"):
                continue
            if low == "cookie":
                value = strip_cookie(value, COOKIE_NAME)
                if not value:
                    continue
            headers.append((key, value))
        headers += [
            ("X-Forwarded-For", self.client_ip()),
            ("X-Forwarded-Proto", "http"),
            ("X-Forwarded-Host", self.public_host()),
        ]
        return headers

    def read_chunked_body(self):
        body = bytearray()
        while True:
            size_line = self.rfile.readline(65537)
            size = int(size_line.split(b";")[0].strip() or b"0", 16)
            if size == 0:
                while self.rfile.readline(65537) not in (b"\r\n", b"\n", b""):
                    pass
                return bytes(body)
            body += self.rfile.read(size)
            self.rfile.readline(65537)
            if len(body) > 2 * 1024 ** 3:
                raise ValueError("request body too large")

    def handle_proxy(self, port):
        body = None
        length = self.headers.get("Content-Length")
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            body = self.read_chunked_body()

        upstream = http.client.HTTPConnection("127.0.0.1", port, timeout=None)
        try:
            try:
                upstream.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
                for key, value in self.forward_headers(port):
                    upstream.putheader(key, value)
                if body is not None:
                    upstream.putheader("Content-Length", str(len(body)))
                elif length is not None:
                    upstream.putheader("Content-Length", length)
                upstream.endheaders()
                if body is not None:
                    upstream.send(body)
                elif length:
                    remaining = int(length)
                    while remaining > 0:
                        chunk = self.rfile.read(min(remaining, 1024 * 1024))
                        if not chunk:
                            break
                        upstream.send(chunk)
                        remaining -= len(chunk)
                response = upstream.getresponse()
            except (ConnectionError, OSError, http.client.HTTPException):
                return self.handle_upstream_down()

            self.send_response_only(response.status, response.reason)
            for key, value in response.getheaders():
                if key.lower() not in NOT_FORWARDED:
                    self.send_header(key, value)
            content_length = response.getheader("Content-Length")
            if self.command == "HEAD" or response.status in (204, 304) or response.status < 200:
                if content_length is not None:
                    self.send_header("Content-Length", content_length)
                self.end_headers()
                return
            if content_length is not None:
                self.send_header("Content-Length", content_length)
                self.end_headers()
                while True:
                    chunk = response.read(256 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            else:
                # Streaming (server-sent events for the chat): relay each piece
                # as soon as it arrives.
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                while True:
                    chunk = response.read1(256 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
                    self.wfile.flush()
                self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()
        except (OSError, http.client.HTTPException, ValueError):
            # The browser went away, or TextGen stopped in the middle of a reply.
            self.close_connection = True
        finally:
            upstream.close()

    def handle_tunnel(self):
        """Raw relay for websocket upgrades (unused by current Gradio, kept for safety)."""
        try:
            up = socket.create_connection(("127.0.0.1", self.upstream_port))
        except OSError:
            return self.handle_upstream_down()
        lines = [f"{self.command} {self.path} {self.request_version}\r\n",
                 f"Host: 127.0.0.1:{self.upstream_port}\r\n",
                 f"X-Forwarded-Host: {self.public_host()}\r\n"]
        for key, value in self.headers.items():
            low = key.lower()
            if low == "host" or low.startswith("x-forwarded-"):
                continue
            if low == "cookie":
                value = strip_cookie(value, COOKIE_NAME)
                if not value:
                    continue
            lines.append(f"{key}: {value}\r\n")
        lines.append("\r\n")
        up.sendall("".join(lines).encode("latin-1"))
        client = self.connection

        def pump(src, dst):
            try:
                while True:
                    data = src.recv(65536)
                    if not data:
                        break
                    dst.sendall(data)
            except OSError:
                pass
            finally:
                try:
                    dst.shutdown(socket.SHUT_WR)
                except OSError:
                    pass

        relay = threading.Thread(target=pump, args=(up, client), daemon=True)
        relay.start()
        pump(client, up)
        relay.join()
        up.close()
        self.close_connection = True


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows SO_REUSEADDR lets a second copy bind the same port, so ask
    # for the port exclusively instead.
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        socketserver.TCPServer.server_bind(self)  # skips HTTPServer's getfqdn() lookup
        self.server_name, self.server_port = self.server_address[:2]


# ---------------------------------------------------------------------------
# Running TextGen behind the gate
# ---------------------------------------------------------------------------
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
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(("10.255.255.255", 1))  # no packet is sent; this picks the main adapter
        add(probe.getsockname()[0])
        probe.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass
    return found


def print_urls(cfg, with_api=False):
    port = cfg["listen_port"]
    lines = [f"  On this PC:        http://127.0.0.1:{port}"]
    api_host = "127.0.0.1"
    if cfg["listen_host"] not in ("127.0.0.1", "localhost"):
        ips = lan_addresses()
        if ips:
            api_host = ips[0]
            lines.append(f"  On your network:   http://{ips[0]}:{port}   (phone, laptop, tablet...)")
            for ip in ips[1:]:
                lines.append(f"                     http://{ip}:{port}")
        lines.append(f"                     http://{socket.gethostname()}:{port}")
    if with_api:
        if cfg.get("open_api"):
            lines.append(f"  API, no password:  http://{api_host}:{port}/v1   (OpenAI-compatible; any API key works)")
        else:
            lines.append(f"  API:               http://{api_host}:{port}/v1   (needs the password; INSTALL.bat -OpenApi opens it)")
    return lines


def filter_args(args, blocked, with_value, why):
    kept, skip_next = [], False
    for arg in args:
        if skip_next:
            skip_next = False
            continue
        name = arg.split("=", 1)[0]
        if name in blocked:
            log(f"[gate] ignoring {name}: {why}")
            skip_next = name in with_value and "=" not in arg
            continue
        kept.append(arg)
    return kept


def filter_textgen_args(args):
    return filter_args(args, BLOCKED_FLAGS, FLAGS_WITH_VALUE, "the gate handles network access and the password.")


def filter_llama_args(args):
    return filter_args(args, LLAMA_BLOCKED_FLAGS, LLAMA_BLOCKED_FLAGS, "the gate sets the address of llama-server.")


def cmd_flags_are_safe(textgen_args):
    """TextGen reads user_data/CMD_FLAGS.txt by itself, so check it the same way it does."""
    user_data = None
    for i, arg in enumerate(textgen_args):
        if arg == "--user-data-dir" and i + 1 < len(textgen_args):
            user_data = textgen_args[i + 1]
        elif arg.startswith("--user-data-dir="):
            user_data = arg.split("=", 1)[1]
    if not user_data:
        return True
    path = Path(user_data) / "CMD_FLAGS.txt"
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return True
    text = " ".join(
        line.strip().rstrip("\\").strip()
        for line in lines
        if line.strip().rstrip("\\").strip() and not line.strip().startswith("#")
    )
    try:
        tokens = shlex.split(text)
    except ValueError:
        return True
    unsafe = sorted({t.split("=", 1)[0] for t in tokens} & UNSAFE_CMD_FLAGS)
    if unsafe:
        log(f"[gate] {path} contains {', '.join(unsafe)}, which would put TextGen on the")
        log("[gate] network WITHOUT the password. Remove it from that file and start again;")
        log("[gate] the gate already makes TextGen reachable on your network.")
        return False
    return True


def port_is_free(port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        sock.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_until_ready(port, child, stop, health_path=None):
    """TextGen: ready once its web UI answers at all. llama-server: ready once
    /health answers 200 (it answers 503 while the model is loading)."""
    while not stop.is_set() and child.poll() is None:
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            conn.request("GET", health_path or "/")
            response = conn.getresponse()
            response.read()
            conn.close()
            if health_path is None or response.status == 200:
                return True
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(1)
    return False


class OutputTail:
    """Copies a child's console output to ours as it comes, and keeps the end
    of it, so a failed start can be diagnosed."""

    def __init__(self, stream, keep=96 * 1024):
        self.stream = stream
        self.keep = keep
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
            try:
                if out is not None:
                    out.write(chunk)
                    out.flush()
            except (OSError, ValueError):
                pass

    def text(self):
        self.thread.join(timeout=5)
        with self.lock:
            return self.buffer.decode("utf-8", "replace")


def arg_value(args, names):
    """(index, value) of the last occurrence of a flag, or (None, None)."""
    found = (None, None)
    for i, arg in enumerate(args):
        name, eq, value = arg.partition("=")
        if name in names:
            if eq:
                found = (i, value)
            elif i + 1 < len(args):
                found = (i, args[i + 1])
    return found


def without_flag(args, names):
    return [a for a in args if a.split("=", 1)[0] not in names]


def llama_fallback(args, output):
    """After llama-server stopped while loading: the arguments to try next and
    what changed, or (None, None) when there is nothing left to try. Out of
    GPU memory: halve the context window (not below 16K). Anything else:
    retry once without backend sampling (-bs), which is still experimental."""
    low = output.lower()
    if any(marker in low for marker in OOM_MARKERS):
        index, value = arg_value(args, {"-c", "--ctx-size"})
        try:
            ctx = int(value)
        except (TypeError, ValueError):
            ctx = 0
        if index is not None and ctx > 16384:
            smaller = max(16384, (ctx // 2) // 4096 * 4096)
            new = list(args)
            if "=" in new[index]:
                new[index] = f"{new[index].split('=', 1)[0]}={smaller}"
            else:
                new[index + 1] = str(smaller)
            return new, f"out of GPU memory: context {ctx:,} -> {smaller:,} tokens"
        return None, None
    if any(a.split("=", 1)[0] in ("-bs", "--backend-sampling") for a in args):
        return without_flag(args, {"-bs", "--backend-sampling"}), "without backend sampling (-bs)"
    return None, None


def wait_for_child(child, name):
    """Wait for the model server to exit. Ctrl+C reaches it too (same console);
    give it time to unload the model, and stop it outright on a second Ctrl+C
    or after 20 seconds. Returns (exit code, stopped by the user)."""
    deadline = None
    while True:
        try:
            return child.wait(timeout=0.5), deadline is not None
        except subprocess.TimeoutExpired:
            if deadline is not None and time.time() > deadline:
                child.kill()
        except KeyboardInterrupt:
            if deadline is None:
                log(f"[gate] Stopping {name}...")
                deadline = time.time() + 20
            else:
                child.kill()


def clean_env():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    env["PYTHONUTF8"] = "1"
    env["PYTHONNOUSERSITE"] = "1"
    return env


def run_gate(cfg, config_path, engine_args, open_browser, app_dir=None, llama_server=None, name=None):
    if not cfg.get("password") or not cfg.get("secret"):
        if sys.stdin and sys.stdin.isatty():
            print("[gate] No password is set yet.")
            set_password(cfg, prompt_new_password())
            save_config(config_path, cfg)
        else:
            log("[gate] No password is set. Run SET-PASSWORD.bat first.")
            return 1

    upstream_port = int(cfg["upstream_port"])
    name = name or ("llama.cpp" if llama_server else "TextGen")
    if llama_server:
        exe = Path(llama_server).resolve()
        if not exe.exists():
            log(f"[gate] {exe} not found. Run INSTALL.bat again to download llama.cpp.")
            return 1
        api_port = upstream_port   # llama-server serves its web UI and /v1 on one port
        engine_args = filter_llama_args(engine_args)
    else:
        app_dir = Path(app_dir).resolve()
        server_py = app_dir / "server.py"
        if not server_py.exists():
            log(f"[gate] {server_py} not found.")
            return 1
        if not cmd_flags_are_safe(engine_args):
            return 1
        api_port = int(cfg.get("api_port") or 5000)
        if not port_is_free(api_port):
            taken = api_port
            api_port = free_port()
            log(f"[gate] Port {taken} is in use by another program; TextGen's API uses {api_port} on this PC instead.")
            log("[gate] (Other PCs still reach the API through the gate, unchanged.)")

    GateHandler.live = LiveConfig(Path(config_path), cfg)
    GateHandler.throttle = Throttle()
    GateHandler.upstream_port = upstream_port
    GateHandler.api_port = api_port
    GateHandler.name = name

    try:
        server = GateServer((cfg["listen_host"], int(cfg["listen_port"])), GateHandler)
    except OSError as exc:
        log(f"[gate] Cannot listen on port {cfg['listen_port']}: {exc}")
        log("[gate] Is TextGen or the Qwen4 launcher already running in another window?")
        return 1
    threading.Thread(target=server.serve_forever, daemon=True).start()

    env = clean_env()
    args = list(engine_args)
    code = 1
    for attempt in range(6):
        ready = threading.Event()
        GateHandler.ready = ready
        tail = None
        if llama_server:
            for key in ("LLAMA_ARG_HOST", "LLAMA_ARG_PORT", "LLAMA_ARG_API_PREFIX"):
                env.pop(key, None)
            command = [str(exe)] + args + ["--host", "127.0.0.1", "--port", str(upstream_port)]
            child = subprocess.Popen(command, cwd=str(exe.parent), env=env,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            tail = OutputTail(child.stdout)
            health = "/health"
        else:
            env.pop("OPENEDAI_PORT", None)
            command = [sys.executable, str(server_py), "--portable", "--api", "--api-port", str(api_port),
                       "--listen-port", str(upstream_port)] + filter_textgen_args(args)
            child = subprocess.Popen(command, cwd=str(app_dir), env=env)
            health = None
        stop = threading.Event()

        def announce(child=child, stop=stop, ready=ready, health=health):
            if wait_until_ready(upstream_port, child, stop, health):
                ready.set()
                bar = "  " + "=" * 64
                log("\n".join(["", bar, f"  {name} is ready. Open it in a browser:"]
                              + print_urls(GateHandler.live.get(), with_api=True) + [
                    "  Sign in with your password; tick 'Remember me' to skip it next time.",
                    f"  (The 127.0.0.1:{upstream_port} address above is internal; use the ones here.)",
                    bar, ""]))
                if open_browser:
                    webbrowser.open(f"http://127.0.0.1:{cfg['listen_port']}/")

        threading.Thread(target=announce, daemon=True).start()
        code, by_user = wait_for_child(child, name)
        stop.set()
        if by_user:
            code = 0
        if by_user or ready.is_set() or not llama_server:
            break
        output = tail.text()
        retry, why = llama_fallback(args, output)
        if retry is None:
            low = output.lower()
            log("")
            log(f"[gate] llama-server stopped while loading the model (exit code {code}). The lines above say why.")
            if "unknown model architecture" in low:
                log("[gate] This llama.cpp is too old for the model: run UPDATE.bat to get a newer build.")
            elif any(marker in low for marker in OOM_MARKERS):
                log("[gate] Out of GPU memory: close games and other GPU apps, then start it again.")
            break
        log("")
        log(f"[gate] llama-server stopped while loading; trying again, {why}.")
        if "context" in why:
            log("[gate] To start with a smaller context directly, add  -c <tokens>  to the launcher,")
            log("[gate] e.g. START-qwen4.bat -c 65536, or run INSTALL.bat -Model qwen4 -ContextSize 65536.")
        args = retry
    server.shutdown()
    server.server_close()
    return code


def main(argv):
    if "--" in argv:
        split = argv.index("--")
        own, textgen_args = argv[1:split], argv[split + 1:]
    else:
        own, textgen_args = argv[1:], []

    parser = argparse.ArgumentParser(description="Password gate for TextGen on your network.")
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--app", help="TextGen app folder (the one with server.py)")
    parser.add_argument("--llama-server", help="run this llama-server executable instead of TextGen")
    parser.add_argument("--name", help="name shown on the sign-in page and in the console")
    parser.add_argument("--set-password", action="store_true", help="Ask for a new password and save its hash.")
    parser.add_argument("--generate-password", action="store_true", help="Set a random password and print it once.")
    parser.add_argument("--has-password", action="store_true", help="Exit 0 if a password is set, 3 if not.")
    parser.add_argument("--init", action="store_true", help="Create or update the config, keeping the password.")
    parser.add_argument("--listen-host")
    parser.add_argument("--listen-port", type=int)
    parser.add_argument("--upstream-port", type=int)
    parser.add_argument("--api-port", type=int, help="TextGen's API port on 127.0.0.1 (default 5000)")
    parser.add_argument("--open-api", choices=("on", "off"), help="serve /v1 without the password")
    parser.add_argument("--print-urls", action="store_true")
    parser.add_argument("--open-browser", action="store_true")
    args = parser.parse_args(own)

    cfg = load_config(args.config)

    if args.init:
        if args.listen_host:
            cfg["listen_host"] = args.listen_host
        if args.listen_port:
            cfg["listen_port"] = args.listen_port
        if args.upstream_port:
            cfg["upstream_port"] = args.upstream_port
        if int(cfg["listen_port"]) == int(cfg["upstream_port"]):
            cfg["upstream_port"] = int(cfg["listen_port"]) + 1
        if args.api_port:
            cfg["api_port"] = args.api_port
        if int(cfg["api_port"]) in (int(cfg["listen_port"]), int(cfg["upstream_port"])):
            cfg["api_port"] = max(int(cfg["listen_port"]), int(cfg["upstream_port"])) + 1
        if args.open_api:
            cfg["open_api"] = args.open_api == "on"
        save_config(args.config, cfg)
        return 0
    if args.has_password:
        return 0 if cfg.get("password") and cfg.get("secret") else 3
    if args.set_password:
        set_password(cfg, prompt_new_password())
        save_config(args.config, cfg)
        print("  Password saved. Browsers that were remembered must sign in again.")
        return 0
    if args.generate_password:
        password = secrets.token_urlsafe(9)
        set_password(cfg, password)
        save_config(args.config, cfg)
        print(f"  Generated password: {password}")
        print("  Write it down; it is not stored anywhere. Change it with SET-PASSWORD.bat.")
        return 0
    if args.print_urls:
        print("\n".join(print_urls(cfg, with_api=True)))
        return 0
    if not args.app and not args.llama_server:
        parser.error("--app (TextGen) or --llama-server is required")
    return run_gate(cfg, args.config, textgen_args, args.open_browser,
                    app_dir=args.app, llama_server=args.llama_server, name=args.name)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
