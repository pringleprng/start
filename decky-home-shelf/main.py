"""Home Shelf backend.

- Keeps the settings (and the list of games hidden from Home) in
  ~/homebrew/settings/<plugin folder>/settings.json so they survive reboots,
  Steam updates and plugin updates.
- Looks up which series each game belongs to (Halo, Final Fantasy, ...) from two
  free sources, no account or key needed, sending only Steam app IDs:
    * Wikidata, the open database behind Wikipedia ("part of the series").
    * Steam's own store ("Franchise", set by the publisher).
  Answers are kept in series.json next to the settings, so each game is looked
  up once (and again after 30 days).
- Reads the CPU and GPU temperatures for Home's top bar from Linux's hardware
  sensors (/sys/class/hwmon), and nvidia-smi for NVIDIA cards.
"""

import asyncio
import glob
import json
import os
import re
import shutil
import ssl
import subprocess
import time
import urllib.parse
import urllib.request

import decky

SETTINGS_FILE = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")
SERIES_FILE = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "series.json")

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
STEAM_STORE_ITEMS = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1"
CACHE_VERSION = 2  # 2: Wikidata series only (no broad "media franchise") + Steam franchises
USER_AGENT = "HomeShelf/1.0 (Decky Loader plugin; game series lookup)"
SERIES_MAX_AGE = 30 * 24 * 3600
BATCH = 150
STEAM_BATCH = 100


# ---------- temperatures ----------

HWMON_DIR = "/sys/class/hwmon"
THERMAL_DIR = "/sys/class/thermal"
PCI_DIR = "/sys/bus/pci/devices"


def _read(path: str):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return f.read().strip()
    except Exception:  # missing, or a sleeping GPU refusing to answer
        return None


def _sensors() -> list:
    """Every temperature Linux reports: [{"chip", "label", "c", "dev"}]."""
    out = []
    for hw in sorted(glob.glob(os.path.join(HWMON_DIR, "hwmon*"))):
        chip = _read(os.path.join(hw, "name")) or ""
        dev = os.path.realpath(os.path.join(hw, "device")) if os.path.exists(os.path.join(hw, "device")) else hw
        for inp in sorted(glob.glob(os.path.join(hw, "temp*_input"))):
            try:
                c = int(_read(inp)) / 1000.0
            except (TypeError, ValueError):
                continue
            if not -30 < c < 150:  # nonsense: a missing probe, an error code
                continue
            label = _read(inp[: -len("_input")] + "_label") or ""
            out.append({"chip": chip, "label": label, "c": c, "dev": dev})
    return out


def _thermal_zone(kind: str):
    for zone in sorted(glob.glob(os.path.join(THERMAL_DIR, "thermal_zone*"))):
        if (_read(os.path.join(zone, "type")) or "") == kind:
            try:
                return int(_read(os.path.join(zone, "temp"))) / 1000.0
            except (TypeError, ValueError):
                pass
    return None


def _pick(sensors: list, chips: set, labels: list):
    """The first sensor on one of `chips` with one of `labels` (in order of preference; "" = any)."""
    for want in labels:
        for s in sensors:
            if s["chip"] in chips and (want == "" or s["label"].lower() == want.lower()):
                return s
    return None


def _nvidia_temp():
    """An NVIDIA card's temperature, unless it's asleep (asking would wake it and use battery)."""
    awake = False
    for dev in glob.glob(os.path.join(PCI_DIR, "*")):
        if (_read(os.path.join(dev, "vendor")) or "").lower() == "0x10de" and (_read(os.path.join(dev, "class")) or "").startswith("0x03"):
            if (_read(os.path.join(dev, "power", "runtime_status")) or "active") != "suspended":
                awake = True
    smi = shutil.which("nvidia-smi")
    if not awake or not smi:
        return None
    try:
        out = subprocess.run(
            [smi, "--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=3,
        ).stdout
        values = [float(x) for x in out.split() if re.fullmatch(r"\d+(\.\d+)?", x)]
        return max(values) if values else None
    except Exception:
        return None


def read_temps() -> dict:
    """{"cpu", "gpu", "apu": °C or None, "from": {"cpu", "gpu", "apu": where each came from}}.
    "apu" is used instead of both when the only sensor is a chip that is CPU and GPU in one
    (a Steam Deck, for example)."""
    sensors = _sensors()
    found = {"cpu": None, "gpu": None, "apu": None, "from": {}}

    def put(kind, value, where):
        if value is not None:
            found[kind] = round(value, 1)
            found["from"][kind] = where

    # CPU: AMD (Tctl is what the fans follow), Intel (the whole package), ARM boards.
    cpu = (
        _pick(sensors, {"k10temp", "zenpower"}, ["Tctl", "Tdie", ""])
        or _pick(sensors, {"coretemp"}, ["Package id 0", ""])
        or _pick(sensors, {"cpu_thermal", "cpu-thermal", "soc_thermal"}, [""])
    )
    if cpu and cpu["chip"] == "coretemp" and cpu["label"] != "Package id 0":
        cpu = max((s for s in sensors if s["chip"] == "coretemp"), key=lambda s: s["c"])
    if cpu:
        put("cpu", cpu["c"], f"{cpu['chip']} {cpu['label']}".strip())
    else:
        put("cpu", _thermal_zone("x86_pkg_temp"), "x86_pkg_temp")

    # GPU: a separate graphics card over the one built into the processor.
    amd = {}
    for s in sensors:
        if s["chip"] == "amdgpu":
            amd.setdefault(s["dev"], []).append(s)
    def amd_edge(group):
        return _pick(group, {"amdgpu"}, ["edge", "junction", ""])
    cards = [g for g in amd.values() if any(s["label"].lower() in ("junction", "mem") for s in g)]
    built_in = [g for g in amd.values() if g not in cards]
    nvidia = _nvidia_temp()
    other = _pick(sensors, {"nouveau"}, [""]) or _pick(sensors, {"xe"}, ["pkg", ""])
    if nvidia is not None:
        put("gpu", nvidia, "nvidia-smi")
    elif cards:
        s = amd_edge(cards[0])
        put("gpu", s["c"], f"amdgpu {s['label']}".strip())
    elif other:
        put("gpu", other["c"], f"{other['chip']} {other['label']}".strip())
    elif built_in:
        s = amd_edge(built_in[0])
        if found["cpu"] is None:
            # One chip doing both (Steam Deck, other handhelds): show it once.
            put("apu", s["c"], f"amdgpu {s['label']}".strip())
        else:
            put("gpu", s["c"], f"amdgpu {s['label']}".strip())
    return found


def _read_json(path: str) -> dict:
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except FileNotFoundError:
        return {}
    except Exception as e:  # corrupt file: start over instead of breaking Home
        decky.logger.error(f"Could not read {path}: {e}")
        return {}


def _write_json(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)  # atomic: never leaves a half-written file


def _ssl_context() -> ssl.SSLContext:
    """Decky's bundled Python may not know where the system's certificates are."""
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        pass
    for path in ("/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/cert.pem"):
        if os.path.exists(path):
            return ssl.create_default_context(cafile=path)
    return ssl.create_default_context()


def _sparql(appids: list) -> str:
    values = " ".join(f'"{int(a)}"' for a in appids)
    # P1733 = Steam application ID, P179 = part of the series. (Not P8345 "media franchise":
    # far too broad, e.g. every Star Wars game together.)
    return f"""SELECT ?steam ?seriesLabel WHERE {{
  VALUES ?steam {{ {values} }}
  ?game wdt:P1733 ?steam .
  OPTIONAL {{ ?game wdt:P179 ?series . }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}"""


def parse_sparql(body: dict, appids: list) -> dict:
    """Wikidata's answer -> {appid: [series names]}; [] means "no series known"."""
    found = {int(a): [] for a in appids}
    for row in (body.get("results") or {}).get("bindings") or []:
        try:
            appid = int(row["steam"]["value"])
        except (KeyError, ValueError, TypeError):
            continue
        if appid not in found:
            continue
        # Skip unlabelled items ("Q12345").
        name = (row.get("seriesLabel") or {}).get("value")
        if name and not re.fullmatch(r"Q\d+", name) and name not in found[appid]:
            found[appid].append(name)
    return found


def parse_steam_items(body: dict, appids: list) -> dict:
    """Steam's store answer -> {appid: [franchise names]}; [] means "no franchise"."""
    found = {int(a): [] for a in appids}
    for item in (body.get("response") or {}).get("store_items") or []:
        try:
            appid = int(item.get("appid") or item.get("id"))
        except (TypeError, ValueError):
            continue
        if appid not in found:
            continue
        for f in (item.get("basic_info") or {}).get("franchises") or []:
            name = (f or {}).get("name")
            if isinstance(name, str) and name.strip() and name not in found[appid]:
                found[appid].append(name.strip())
    return found


def _ask_steam(appids: list) -> dict:
    request = {
        "ids": [{"appid": int(a)} for a in appids],
        "context": {"language": "english", "country_code": "US"},
        "data_request": {"include_basic_info": True},
    }
    url = STEAM_STORE_ITEMS + "?" + urllib.parse.urlencode({"input_json": json.dumps(request, separators=(",", ":"))})
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=25, context=_ssl_context()) as r:
        return parse_steam_items(json.load(r), appids)


def _ask_wikidata(appids: list) -> dict:
    data = urllib.parse.urlencode({"query": _sparql(appids), "format": "json"}).encode()
    req = urllib.request.Request(
        WIKIDATA_SPARQL,
        data=data,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/sparql-results+json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    with urllib.request.urlopen(req, timeout=25, context=_ssl_context()) as r:
        return parse_sparql(json.load(r), appids)


class Plugin:
    async def get_settings(self) -> dict:
        return _read_json(SETTINGS_FILE)

    async def save_settings(self, settings: dict) -> bool:
        if not isinstance(settings, dict):
            return False
        try:
            _write_json(SETTINGS_FILE, settings)
            return True
        except Exception as e:
            decky.logger.error(f"Could not save {SETTINGS_FILE}: {e}")
            return False

    @staticmethod
    def _answers(cache: dict) -> dict:
        """{"appid": {"series": [Wikidata series], "steam": [Steam franchises]}}"""
        return {
            k: {"series": v.get("s", []), "steam": v.get("f", [])}
            for k, v in cache.items()
            if isinstance(v, dict) and v.get("v") == CACHE_VERSION
        }

    async def get_series(self) -> dict:
        """Everything already looked up."""
        return self._answers(_read_json(SERIES_FILE))

    async def lookup_series(self, appids: list) -> dict:
        """Looks up the games not yet known (or known for over 30 days) and returns all of them."""
        cache = _read_json(SERIES_FILE)
        now = time.time()
        wanted = []
        for a in appids or []:
            try:
                a = int(a)
            except (TypeError, ValueError):
                continue
            hit = cache.get(str(a))
            if not isinstance(hit, dict) or hit.get("v") != CACHE_VERSION or now - hit.get("t", 0) > SERIES_MAX_AGE:
                wanted.append(a)
        loop = asyncio.get_event_loop()
        for i in range(0, len(wanted), BATCH):
            batch = wanted[i : i + BATCH]
            try:
                series = await loop.run_in_executor(None, _ask_wikidata, batch)
            except Exception as e:  # offline, Wikidata busy, ...: try again next time
                decky.logger.warning(f"Wikidata series lookup failed: {e}")
                break
            franchises = {}
            steam_failed = set()
            for j in range(0, len(batch), STEAM_BATCH):
                part = batch[j : j + STEAM_BATCH]
                try:
                    franchises.update(await loop.run_in_executor(None, _ask_steam, part))
                except Exception as e:  # Steam's store is optional: Wikidata alone is still useful
                    decky.logger.warning(f"Steam franchise lookup failed: {e}")
                    steam_failed.update(part)
            for a in batch:
                # If Steam's half failed, ask again in a day rather than in 30.
                t = now - SERIES_MAX_AGE + 24 * 3600 if a in steam_failed else now
                cache[str(a)] = {"s": series.get(a, []), "f": franchises.get(a, []), "t": t, "v": CACHE_VERSION}
            try:
                _write_json(SERIES_FILE, cache)
            except Exception as e:
                decky.logger.error(f"Could not save {SERIES_FILE}: {e}")
        return self._answers(cache)

    async def get_temps(self) -> dict:
        """CPU and GPU temperatures in °C (see read_temps); cached for a moment."""
        now = time.time()
        cached = getattr(self, "_temps", None)
        if cached and now - cached[0] < 1.5:
            return cached[1]
        try:
            temps = await asyncio.get_event_loop().run_in_executor(None, read_temps)
        except Exception as e:
            decky.logger.error(f"Could not read temperatures: {e}")
            temps = {"cpu": None, "gpu": None, "apu": None, "from": {}}
        if not cached:
            decky.logger.info(f"Temperatures from: {temps['from'] or 'no sensors found'}")
        self._temps = (now, temps)
        return temps

    async def _main(self):
        decky.logger.info(f"Home Shelf loaded, settings in {SETTINGS_FILE}")

    async def _unload(self):
        pass
