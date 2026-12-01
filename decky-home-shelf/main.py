"""Home Shelf backend: keeps the settings (and the list of games hidden from Home)
in ~/homebrew/settings/<plugin folder>/settings.json so they survive reboots,
Steam updates and plugin updates."""

import json
import os

import decky

SETTINGS_FILE = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")


def _read() -> dict:
    try:
        with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except FileNotFoundError:
        return {}
    except Exception as e:  # corrupt file: start over instead of breaking Home
        decky.logger.error(f"Could not read {SETTINGS_FILE}: {e}")
        return {}


def _write(data: dict) -> None:
    os.makedirs(os.path.dirname(SETTINGS_FILE), exist_ok=True)
    tmp = SETTINGS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, SETTINGS_FILE)  # atomic: never leaves a half-written file


class Plugin:
    async def get_settings(self) -> dict:
        return _read()

    async def save_settings(self, settings: dict) -> bool:
        if not isinstance(settings, dict):
            return False
        try:
            _write(settings)
            return True
        except Exception as e:
            decky.logger.error(f"Could not save {SETTINGS_FILE}: {e}")
            return False

    async def _main(self):
        decky.logger.info(f"Home Shelf loaded, settings in {SETTINGS_FILE}")

    async def _unload(self):
        pass
