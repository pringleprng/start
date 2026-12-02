"""Home Shelf backend.

- Keeps the settings (and the list of games hidden from Home) in
  ~/homebrew/settings/<plugin folder>/settings.json so they survive reboots,
  Steam updates and plugin updates.
- Looks up which series each game belongs to (Halo, Final Fantasy, ...) on
  Wikidata, the free, open database behind Wikipedia: no account or key needed.
  Only Steam app IDs are sent. Answers are kept in series.json next to the
  settings, so each game is looked up once (and again after 30 days).
"""

import asyncio
import json
import os
import re
import ssl
import time
import urllib.parse
import urllib.request

import decky

SETTINGS_FILE = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")
SERIES_FILE = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "series.json")

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
USER_AGENT = "HomeShelf/1.0 (Decky Loader plugin; game series lookup)"
SERIES_MAX_AGE = 30 * 24 * 3600
BATCH = 150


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
    # P1733 = Steam application ID, P179 = part of the series, P8345 = media franchise.
    return f"""SELECT ?steam ?seriesLabel ?franchiseLabel WHERE {{
  VALUES ?steam {{ {values} }}
  ?game wdt:P1733 ?steam .
  OPTIONAL {{ ?game wdt:P179 ?series . }}
  OPTIONAL {{ ?game wdt:P8345 ?franchise . }}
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
        # Series first, franchise as a fallback; skip unlabelled items ("Q12345").
        for field in ("seriesLabel", "franchiseLabel"):
            name = (row.get(field) or {}).get("value")
            if name and not re.fullmatch(r"Q\d+", name) and name not in found[appid]:
                found[appid].append(name)
    return found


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

    async def get_series(self) -> dict:
        """Everything already looked up: {"appid": [series names]}."""
        cache = _read_json(SERIES_FILE)
        return {k: v.get("s", []) for k, v in cache.items() if isinstance(v, dict)}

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
            if not isinstance(hit, dict) or now - hit.get("t", 0) > SERIES_MAX_AGE:
                wanted.append(a)
        loop = asyncio.get_event_loop()
        for i in range(0, len(wanted), BATCH):
            batch = wanted[i : i + BATCH]
            try:
                answers = await loop.run_in_executor(None, _ask_wikidata, batch)
            except Exception as e:  # offline, Wikidata busy, ...: try again next time
                decky.logger.warning(f"Wikidata series lookup failed: {e}")
                break
            for a, names in answers.items():
                cache[str(a)] = {"s": names, "t": now}
            try:
                _write_json(SERIES_FILE, cache)
            except Exception as e:
                decky.logger.error(f"Could not save {SERIES_FILE}: {e}")
        return {k: v.get("s", []) for k, v in cache.items() if isinstance(v, dict)}

    async def _main(self):
        decky.logger.info(f"Home Shelf loaded, settings in {SETTINGS_FILE}")

    async def _unload(self):
        pass
