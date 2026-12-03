"""Helper for the textgen-5090 installer.

It runs on the Python that ships inside the TextGen portable build, so it
needs nothing extra installed. The PowerShell installer calls it to:

  probe <file.gguf> [<part2.gguf> ...]
      Read GGUF metadata (works on a partial download too) and print JSON:
      architecture, context length, layers, hidden size, and whether the
      file carries Qwen's built-in MTP head (blk.*.nextn.* tensors), which
      llama.cpp uses for draft-mtp speculative decoding. For a vision
      projector (mmproj, architecture "clip") it also reports the size it
      projects to, which must equal the language model's hidden size.

  configure <config.json>
      Write user_data/CMD_FLAGS.txt, merge per-model loader settings into
      user_data/models/config-user.yaml, merge UI defaults into
      user_data/settings.yaml and copy the sampler presets.
"""

import json
import shutil
import struct
import sys
from pathlib import Path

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
                # Read in chunks so a truncated file is detected instead of
                # silently seeking past its end.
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
    """Parse the header of one GGUF file (or a truncated prefix of one)."""
    info = {
        "path": str(path),
        "version": None,
        "tensor_count": None,
        "kv": {},
        "kv_complete": False,
        "tensors_complete": False,
        "nextn_tensors": 0,
        "truncated": False,
    }
    with open(path, "rb") as f:
        r = _Reader(f)
        try:
            if r.read(4) != GGUF_MAGIC:
                raise ValueError("not a GGUF file (bad magic)")
            info["version"] = r.u32()
            if info["version"] < 2:
                raise ValueError(f"GGUF version {info['version']} is too old")
            info["tensor_count"] = r.u64()
            kv_count = r.u64()
            for _ in range(kv_count):
                key = r.raw_string().decode("utf-8", "replace")
                vtype = r.u32()
                value = r.value(vtype)
                if key == "tokenizer.chat_template":
                    value = {"string_length": len(value)}
                info["kv"][key] = value
            info["kv_complete"] = True
            for _ in range(info["tensor_count"]):
                name = r.raw_string().decode("utf-8", "replace")
                n_dims = r.u32()
                r.read(8 * n_dims)
                r.read(4 + 8)  # tensor type + data offset
                if ".nextn." in name:
                    info["nextn_tensors"] += 1
            info["tensors_complete"] = True
        except Truncated:
            info["truncated"] = True
    return info


def _find_suffix(kv, suffix):
    for key, value in kv.items():
        if key.endswith(suffix):
            return value
    return None


def probe(paths):
    parts = [read_gguf(Path(p)) for p in paths]
    first = parts[0]
    kv = first["kv"]
    nextn_layers = _find_suffix(kv, ".nextn_predict_layers")
    try:
        nextn_layers = int(nextn_layers or 0)
    except (TypeError, ValueError):
        nextn_layers = 0

    split_count = kv.get("split.count") or 1
    all_tensors_read = (
        all(p["tensors_complete"] for p in parts) and len(parts) >= int(split_count)
    )
    nextn_tensors = sum(p["nextn_tensors"] for p in parts)

    # TextGen itself switches draft-mtp on from the metadata key alone. When
    # every tensor name was read we also require the tensors to be there, so a
    # file that has the key but lost the head is never sent to draft-mtp
    # (llama.cpp refuses to start in that case).
    if nextn_layers <= 0:
        has_mtp = False
    elif all_tensors_read:
        has_mtp = nextn_tensors > 0
    else:
        has_mtp = True

    arch = kv.get("general.architecture")
    return {
        "ok": True,
        "metadata_complete": first["kv_complete"],
        "architecture": arch,
        "name": kv.get("general.name"),
        "file_type": kv.get("general.file_type"),
        "context_length": _find_suffix(kv, ".context_length"),
        "block_count": _find_suffix(kv, ".block_count"),
        "embedding_length": kv.get(f"{arch}.embedding_length") if arch else None,
        "projection_dim": kv.get("clip.vision.projection_dim"),
        "projector_type": kv.get("clip.projector_type") or kv.get("clip.vision.projector_type"),
        "nextn_predict_layers": nextn_layers,
        "nextn_tensors": nextn_tensors,
        "tensors_complete": all_tensors_read,
        "has_mtp": has_mtp,
        "has_chat_template": "tokenizer.chat_template" in kv,
        "split_count": split_count,
    }


def _load_yaml(path):
    import yaml

    if not path.exists():
        return {}
    text = path.read_text(encoding="utf-8")
    data = yaml.safe_load(text) if text.strip() else {}
    if not isinstance(data, dict):
        raise ValueError(f"{path} does not contain a YAML mapping")
    return data


def _dump_yaml(path, data, header=None):
    import yaml

    text = yaml.safe_dump(data, sort_keys=False, allow_unicode=True, default_flow_style=False)
    if header:
        text = header + text
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _backup_once(path):
    if path.exists():
        backup = path.with_name(path.name + ".before-textgen-5090")
        if not backup.exists():
            shutil.copy2(path, backup)


def configure(config_path):
    cfg = json.loads(Path(config_path).read_text(encoding="utf-8-sig"))
    user_data = Path(cfg["user_data_dir"])
    models_dir = user_data / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    report = []

    # 1. Sampler presets (ours are always refreshed; others are left alone).
    presets_src = Path(cfg["presets_src"])
    presets_dst = user_data / "presets"
    presets_dst.mkdir(parents=True, exist_ok=True)
    for preset in sorted(presets_src.glob("*.yaml")):
        shutil.copy2(preset, presets_dst / preset.name)
        report.append(f"preset: {preset.stem}")

    # 2. Per-model loader settings. TextGen matches each key as a regex
    #    against the model file name and uses "<file name>$" itself when you
    #    click "Save settings", so the same key style is used here.
    user_config_path = models_dir / "config-user.yaml"
    user_config = _load_yaml(user_config_path)
    _backup_once(user_config_path)
    fill_only = cfg.get("model_settings_mode") == "fill"
    for model in cfg["models"]:
        key = model["file"] + "$"
        entry = dict(user_config.get(key) or {})
        for name, value in model["settings"].items():
            if not fill_only or name not in entry:
                entry[name] = value
        user_config[key] = entry
        report.append(f"model settings: {model['file']}" + (" (kept your changes)" if fill_only else ""))
    _dump_yaml(user_config_path, user_config)

    # 3. UI defaults: only fill keys that are missing unless a reset was asked
    #    for, so changes made in the UI survive a re-run of the installer.
    settings_path = user_data / "settings.yaml"
    settings = _load_yaml(settings_path)
    reset = bool(cfg.get("reset_settings"))
    if reset:
        _backup_once(settings_path)
    for key, value in cfg["settings"].items():
        if reset or key not in settings:
            settings[key] = value
    _dump_yaml(settings_path, settings)
    report.append("settings.yaml updated" + (" (reset)" if reset else ""))

    # 4. Startup flags. This file is owned by the installer.
    flags_path = user_data / "CMD_FLAGS.txt"
    marker = "# Managed by the textgen-5090 installer"
    if flags_path.exists():
        current = flags_path.read_text(encoding="utf-8", errors="replace")
        if marker not in current:
            _backup_once(flags_path)
    lines = [
        marker + ". Re-run INSTALL.bat / UPDATE.bat to regenerate it.",
        "# Loader settings per model (context, KV cache, MTP) are in models/config-user.yaml.",
        "",
    ]
    lines += cfg["cmd_flags"]
    flags_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    report.append("CMD_FLAGS.txt written")

    print(json.dumps({"ok": True, "report": report}))


def main(argv):
    if len(argv) < 2 or argv[1] not in ("probe", "configure"):
        print(__doc__)
        return 2
    try:
        if argv[1] == "probe":
            if len(argv) < 3:
                print(json.dumps({"ok": False, "error": "no file given"}))
                return 2
            print(json.dumps(probe(argv[2:])))
        else:
            configure(argv[2])
    except Exception as exc:  # report every failure as JSON for the installer
        print(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
