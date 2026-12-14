#!/usr/bin/env bash
# Why isn't Decky showing up in Game Mode? Prints what Decky and Steam are doing. Changes nothing.
# Run on the Bazzite machine (over SSH is fine) while Steam is open in Game Mode.
S=~/.steam/steam
echo "== Decky version: $(cat ~/homebrew/services/.loader.version 2>/dev/null || echo 'not found')"
echo "== Decky service: $(systemctl is-active plugin_loader)"
echo "== Update channel: $(jq -r '.branch // "not set"' ~/homebrew/settings/loader.json 2>/dev/null) (0 = stable, 1 = prerelease)"
echo "== Steam branch: $(cat $S/package/beta 2>/dev/null || echo stable)"
echo "== Steam debugging switch (Decky needs it): $([ -e $S/.cef-enable-remote-debugging ] && echo on || echo MISSING)"
echo "== Decky serving its frontend: HTTP $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:1337/frontend/index.js)"
echo "== Plugins: $(ls ~/homebrew/plugins 2>/dev/null | tr '\n' ',' | sed 's/,$//; s/,/, /g')"
echo "== Decky log (CSS Loader lines left out):"
journalctl -u plugin_loader -b --no-pager -o cat 2>/dev/null | grep -v CSS_Loader | tail -25
echo "== Inside Steam:"
python3 - <<'PY'
import base64, json, os, socket, struct, time, urllib.request

NAMES = ["SharedJSContext", "Steam Shared Context presented by Valve™", "Steam", "SP"]
try:
    tabs = json.load(urllib.request.urlopen("http://127.0.0.1:8080/json", timeout=3))
except Exception as e:
    print(f"Can't reach Steam's debugger on port 8080 ({e}). Decky needs it. Is Steam open in Game Mode?")
    raise SystemExit
print("Steam windows:", ", ".join(sorted({t.get("title") or "?" for t in tabs})))
tab = next((t for t in tabs if t.get("title") in NAMES and "steamloopback.host" in t.get("url", "")), None) or next(
    (t for t in tabs if t.get("title") == "SharedJSContext"), None)
if not tab:
    print("Steam's main script window (SharedJSContext) isn't there, so Decky has nowhere to load.")
    raise SystemExit
url = tab.get("webSocketDebuggerUrl") or f"ws://127.0.0.1:8080/devtools/page/{tab['id']}"
hostport, path = url.split("://", 1)[1].split("/", 1)
host, port = hostport.split(":")
s = socket.create_connection((host, int(port)), timeout=5)
key = base64.b64encode(os.urandom(16)).decode()
s.sendall(f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
          f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
head = b""
while b"\r\n\r\n" not in head:
    c = s.recv(1)
    if not c:
        print("Steam closed the debugger connection.")
        raise SystemExit
    head += c
if b" 101 " not in head.split(b"\r\n")[0]:
    print("Steam refused the debugger connection:", head.split(b"\r\n")[0].decode(errors="replace"))
    raise SystemExit

def send(obj):
    data = json.dumps(obj).encode()
    n = len(data)
    hdr = bytearray([0x81])
    if n < 126:
        hdr.append(0x80 | n)
    elif n < 65536:
        hdr.append(0x80 | 126); hdr += struct.pack(">H", n)
    else:
        hdr.append(0x80 | 127); hdr += struct.pack(">Q", n)
    mask = os.urandom(4)
    s.sendall(bytes(hdr) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

def exact(n):
    b = b""
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c:
            raise EOFError
        b += c
    return b

def recv():
    msg = b""
    while True:
        b0, b1 = exact(2)
        n = b1 & 0x7F
        if n == 126:
            n = struct.unpack(">H", exact(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", exact(8))[0]
        data = exact(n)
        if b0 & 0x0F in (0x8,):
            raise EOFError
        if b0 & 0x0F in (0x9, 0xA):
            continue
        msg += data
        if b0 & 0x80:
            return json.loads(msg)

CHECK = r"""JSON.stringify({
  steamUI: typeof window.webpackChunksteamui !== "undefined" ? "regular (webpack)" : "new (no webpack)",
  steamReady: (() => { try { return window.App?.BFinishedInitBeforeLogin?.() ?? window.App?.BFinishedInitStageOne?.() ?? "unknown"; } catch (e) { return String(e); } })(),
  deckyInjected: !!window.deckyHasLoaded,
  deckyRunning: typeof window.DeckyPluginLoader !== "undefined",
  deckyUI: typeof window.DFL !== "undefined",
  plugins: (() => { try { return window.DeckyPluginLoader.plugins.map((p) => p.name); } catch { return null; } })(),
})"""
send({"id": 1, "method": "Runtime.evaluate", "params": {"expression": CHECK, "returnByValue": True}})
send({"id": 2, "method": "Runtime.enable"})
found, errors, end = None, [], time.time() + 3
s.settimeout(1)
while time.time() < end:
    try:
        m = recv()
    except (socket.timeout, TimeoutError):
        continue
    except EOFError:
        break
    if m.get("id") == 1:
        found = json.loads(m.get("result", {}).get("result", {}).get("value") or "null")
    p = m.get("params", {})
    if m.get("method") == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning", "assert"):
        text = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
        errors.append(f"[{p['type']}] {text}")
    elif m.get("method") == "Runtime.exceptionThrown":
        d = p.get("exceptionDetails", {})
        errors.append("[exception] " + (d.get("exception", {}).get("description") or d.get("text", "")))
s.close()
if found:
    for k, v in found.items():
        print(f"  {k}: {v}")
else:
    print("  (no answer from Steam)")
decky = [e for e in errors if any(w in e for w in ("Decky", "decky", "1337", "Plugin", "DFL", "@decky"))]
print(f"Errors in Steam's console mentioning Decky ({len(decky)} of {len(errors)} errors/warnings):")
for e in (decky or errors)[-12:]:
    print("  " + e.replace("\n", " | ")[:400])
PY
