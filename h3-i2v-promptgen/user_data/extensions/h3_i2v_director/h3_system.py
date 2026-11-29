"""Machine-side helpers for the H3 I2V Director: GPU memory, model files, GPU profiles.

Plain Python (no TextGen imports) so it can be tested on its own.
"""

from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

# --------------------------------------------------------------------------------------
# GPU
# --------------------------------------------------------------------------------------


def _nvidia_smi(query: list[str], timeout: float = 5.0) -> str:
    exe = shutil.which("nvidia-smi")
    if not exe:
        return ""
    try:
        return subprocess.run([exe, *query, "--format=csv,noheader,nounits"], capture_output=True, text=True,
                              timeout=timeout, check=True).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def parse_gpus(out: str) -> list[dict]:
    gpus = []
    for line in out.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) >= 4:
            try:
                used, total = int(float(parts[1])), int(float(parts[2]))
            except ValueError:
                continue
            gpus.append({"name": parts[0], "used_mb": used, "total_mb": total, "free_mb": total - used,
                         "driver": parts[3]})
    return gpus


def gpu_info() -> list[dict]:
    """NVIDIA GPUs from nvidia-smi: [{name, used_mb, total_mb, free_mb, driver}] (empty if unavailable)."""
    return parse_gpus(_nvidia_smi(["--query-gpu=name,memory.used,memory.total,driver_version"]))


def parse_process_vram(out: str, pid: int) -> int | None:
    """VRAM (MiB) used by one process, from `nvidia-smi --query-compute-apps=pid,used_memory`."""
    for line in out.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) >= 2 and parts[0] == str(pid):
            try:
                return int(float(parts[1]))
            except ValueError:
                return None
    return None


def process_vram_mb(pid: int) -> int | None:
    return parse_process_vram(_nvidia_smi(["--query-compute-apps=pid,used_memory"]), pid)


def gpu_summary(gpus: list[dict] | None = None, model_vram_mb: int | None = None) -> str:
    gpus = gpu_info() if gpus is None else gpus
    if not gpus:
        return "GPU: no NVIDIA GPU found (nvidia-smi missing)"
    g = gpus[0]
    text = f"GPU: {g['name']} · {g['used_mb'] / 1024:.1f} / {g['total_mb'] / 1024:.1f} GB in use"
    if model_vram_mb is not None:
        text += f" · the model uses {model_vram_mb / 1024:.1f} GB of it"
    return text


# --------------------------------------------------------------------------------------
# Model files and GPU profiles
# --------------------------------------------------------------------------------------

PROFILES = {
    "fit": "Fit next to Fooocus: Inkling stays within the VRAM budget below, the rest goes to system RAM",
    "full": "Whole GPU: fastest, when Fooocus is closed",
}
DEFAULT_PROFILE = "fit"
VISION_OVERHEAD_MB = 512   # image-encoder work buffers on top of the mmproj weights
DESKTOP_MARGIN_MB = 1024   # what the "whole GPU" profile leaves free


def pick_inkling(models: list[str], mmprojs: list[str]) -> tuple[str, str]:
    """Best guess for the Inkling 2 GGUF and its mmproj among the available files."""
    def score(name: str) -> tuple:
        low = name.lower()
        return ("inkling" in low, "uncensored" in low or "unbound" in low or "heretic" in low, "q4_k_m" in low, name)

    candidates = [m for m in models if m.lower().endswith(".gguf") and "mmproj" not in m.lower()]
    model = max(candidates, key=score) if candidates else ""
    projs = [m for m in mmprojs if m and m != "None"]
    proj_score = lambda n: ("inkling" in n.lower(), "uncensored" in n.lower(), n)  # noqa: E731
    mmproj = max(projs, key=proj_score) if projs else ""
    if model and "inkling" not in model.lower():
        model = ""
    return model, mmproj


# --------------------------------------------------------------------------------------
# Ready model choices: each model with its own vision file (full precision) and settings
# --------------------------------------------------------------------------------------

# The small ones load completely onto the GPU at a fixed size (about 8-9 GB with vision and context),
# so Fooocus keeps the rest. "rules" models get the tab's own rules; the H3 Rewriter gets the exact
# instructions it was trained on. bazzite/install.py has the same list (MODEL_PRESETS) for downloading.
_HUIHUI = "mradermacher/Huihui-Qwen3-VL-8B-Instruct-abliterated-GGUF"
MODEL_PRESETS = {
    "qwen35-rana": {
        "label": "Qwen3.5-9B RANA abliterated", "note": "Qwen3.5-9B with its refusals removed (RANA). Sees pictures well; all on the GPU, about 8-9 GB.", "repo": "abliterant/Qwen3.5-9B-RANA-abliterated-GGUF",
        "model": "Qwen3.5-9B-RANA-abliterated-Q5_K_M.gguf", "family": "Qwen3.5-9B-RANA-abliterated",
        "mmproj": "mmproj-Qwen3.5-9B-RANA-abliterated-BF16.gguf", "style": "rules", "gpu": "all", "ctx": 12288},
    "qwen35-heretic": {
        "label": "Qwen3.5-9B heretic v2", "note": "Qwen3.5-9B decensored with Heretic. Sees pictures well; all on the GPU, about 8-9 GB.", "repo": "mradermacher/Qwen3.5-9B-heretic-v2-GGUF",
        "model": "Qwen3.5-9B-heretic-v2.Q5_K_M.gguf", "family": "Qwen3.5-9B-heretic-v2",
        "mmproj": "Qwen3.5-9B-heretic-v2.mmproj-f16.gguf", "style": "rules", "gpu": "all", "ctx": 12288},
    "qwen3vl-abliterated": {
        "label": "Qwen3-VL-8B abliterated", "note": "Qwen's vision model with its refusals removed (Huihui). Strongest at reading pictures; all on the GPU, about 8-9 GB.", "repo": _HUIHUI,
        "model": "Huihui-Qwen3-VL-8B-Instruct-abliterated.Q5_K_M.gguf",
        "family": "Huihui-Qwen3-VL-8B-Instruct-abliterated",
        "mmproj": "Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-f16.gguf", "style": "rules", "gpu": "all",
        "ctx": 12288},
    "h3-rewriter-8b": {
        "label": "MiniMax H3 Rewriter 8B (on the uncensored Qwen3-VL-8B)", "note": "The MiniMax H3 Rewriter LoRA (trained on H3 prompts) on the uncensored Qwen3-VL-8B, with the instructions it was trained on. All on the GPU, about 9 GB. H3 tabs only (not Fooocus).", "repo": _HUIHUI,
        "model": "Huihui-Qwen3-VL-8B-Instruct-abliterated.Q5_K_M.gguf",
        "family": "Huihui-Qwen3-VL-8B-Instruct-abliterated",
        "mmproj": "Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-f16.gguf",
        "lora_repo": "pytraveler/MiniMax-H3-Prompt-Rewriter-LoRA-8B-GGUF",
        "lora": "MiniMax-H3-Prompt-Rewriter-LoRA-8B-Q8_0.gguf", "style": "rewriter", "gpu": "all", "ctx": 8192},
    "inkling": {
        "label": "Inkling 2 Mini Uncensored (16 GB file, VRAM budget below)", "note": "The big mixture-of-experts model: part on the GPU (VRAM budget below), the rest in system RAM. Slower next to Fooocus.", "family": "Inkling-2-Mini",
        "style": "rules", "gpu": "budget"},
}
OTHER_PRESET = "Other (pick the files below)"
_QUANT_TAIL = re.compile(r"[.\-_](?:ud-)?(?:i?q\d[\w]*|bf16|f16|f32|fp16)\.gguf$", re.IGNORECASE)


def model_family(model_file: str) -> str:
    """The name without quant and extension: Qwen3.5-9B-heretic-v2.Q5_K_M.gguf -> Qwen3.5-9B-heretic-v2."""
    name = Path(model_file or "").name
    return _QUANT_TAIL.sub("", name) if _QUANT_TAIL.search(name) else re.sub(r"\.gguf$", "", name, flags=re.I)


def pair_mmproj(model_file: str, mmprojs: list[str]) -> str:
    """The vision file made for this model: its name contains the model's name; full precision first."""
    family = model_family(model_file).lower()
    if not family:
        return ""

    def score(proj: str) -> tuple:
        low = Path(proj).name.lower()
        bare = re.sub(r"^mmproj[-_.]?", "", low)
        common = 0
        for a, b in zip(bare, family):
            if a != b:
                break
            common += 1
        precise = any(t in low for t in ("bf16", "f16", "f32"))
        return (family in low, common, precise, low)

    projs = [m for m in mmprojs if m and m != "None"]
    best = max(projs, key=score, default="")
    return best if best and (family in best.lower() or score(best)[1] >= max(8, len(family) // 2)) else ""


def preset_files(key: str, models: list[str], mmprojs: list[str], loras: list[str]) -> dict | None:
    """The installed files for a model choice (its own quant first, else another quant of the same model),
    or None when the model, its vision file or its LoRA is missing."""
    p = MODEL_PRESETS.get(key)
    if not p:
        return None
    if key == "inkling":
        model, mmproj = pick_inkling(models, mmprojs)
        mmproj = pair_mmproj(model, mmprojs) or mmproj
    else:
        model = p["model"] if p["model"] in models else next(
            (m for m in sorted(models, reverse=True) if model_family(m) == p["family"]), "")
        mmproj = p["mmproj"] if p["mmproj"] in mmprojs else pair_mmproj(model, mmprojs)
    lora = p.get("lora", "")
    if not model or not mmproj or (lora and lora not in loras):
        return None
    return {"model": model, "mmproj": mmproj, "lora": lora}


def preset_choices(models: list[str], mmprojs: list[str], loras: list[str]) -> list[str]:
    out = []
    for key, p in MODEL_PRESETS.items():
        out.append(p["label"] + ("" if preset_files(key, models, mmprojs, loras) else "  (not downloaded)"))
    return out + [OTHER_PRESET]


def preset_by_label(label: str) -> str:
    label = (label or "").replace("  (not downloaded)", "")
    return next((k for k, p in MODEL_PRESETS.items() if p["label"] == label), "")


def resolve_profile(profile: str) -> str:
    return "full" if profile == "full" else "fit"


def fit_margin_mb(profile: str, budget_gb: float, mmproj_mb: int, gpus: list[dict]) -> int:
    """llama.cpp --fit-target (VRAM to leave free) for a profile.

    "fit": Inkling (model + context + vision file) should use about budget_gb of VRAM, whatever
    else is running. llama.cpp only counts the model and context, so the vision file is taken
    off the budget, and the margin is the GPU's free memory minus what is left.
    """
    if resolve_profile(profile) == "full" or not gpus:
        return DESKTOP_MARGIN_MB
    model_budget = int(budget_gb * 1024) - int(mmproj_mb) - VISION_OVERHEAD_MB
    return max(DESKTOP_MARGIN_MB // 2, gpus[0]["free_mb"] - max(model_budget, 512))


def load_args(mmproj: str, ctx_size: int, margin_mb: int) -> dict:
    """TextGen llama.cpp loader settings: let llama.cpp place layers and MoE experts so that
    margin_mb of VRAM stays free (it moves expert weights to system RAM first)."""
    return {
        "loader": "llama.cpp",
        "ctx_size": int(ctx_size),
        "cache_type": "q8_0",
        "mmproj": mmproj or None,
        "cpu_moe": False,
        "gpu_layers": -1,
        "fit_target": str(int(margin_mb)),
    }
