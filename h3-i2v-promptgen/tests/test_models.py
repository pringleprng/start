"""The tabs' model list: each model with its own vision file, the H3 Rewriter's trained layout, and the
installer's --models / --use."""

import contextlib
import importlib.util
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "user_data" / "extensions"
sys.path.insert(0, str(EXT / "h3_i2v_director"))
sys.path.insert(0, str(EXT / "h3_pov_eyes"))

import h3_core as core  # noqa: E402
import h3_system as sysinfo  # noqa: E402
import pov_core as pov  # noqa: E402

_spec = importlib.util.spec_from_file_location("h3_install_models", ROOT / "bazzite" / "install.py")
inst = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(inst)

MMPROJS = ["mmproj-Inkling-2-Mini-Uncensored-BF16.gguf", "mmproj-Qwen3.5-9B-RANA-abliterated-BF16.gguf",
           "mmproj-model-bf16.gguf", "Qwen3.5-9B-heretic-v2.mmproj-Q8_0.gguf", "Qwen3.5-9B-heretic-v2.mmproj-f16.gguf",
           "Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-f16.gguf"]


class ModelList(unittest.TestCase):
    def test_installer_downloads_what_the_tab_loads(self):
        for key, (repo, model, mmproj, lora_repo, lora) in inst.MODEL_PRESETS.items():
            p = sysinfo.MODEL_PRESETS[key]
            self.assertEqual((p["repo"], p["model"], p["mmproj"], p.get("lora_repo", ""), p.get("lora", "")),
                             (repo, model, mmproj, lora_repo, lora), key)
            self.assertEqual(sysinfo.model_family(model), p["family"], key)
            self.assertEqual(p["gpu"], "all", key)
        self.assertEqual(set(sysinfo.MODEL_PRESETS) - set(inst.MODEL_PRESETS), {"inkling"})

    def test_each_model_gets_the_vision_file_made_for_it(self):
        pairs = {"Inkling-2-Mini-Uncensored-Q4_K_S.gguf": "mmproj-Inkling-2-Mini-Uncensored-BF16.gguf",
                 "Qwen3.5-9B-RANA-abliterated-Q6_K.gguf": "mmproj-Qwen3.5-9B-RANA-abliterated-BF16.gguf",
                 "Qwen3.5-9B-heretic-v2.Q4_K_M.gguf": "Qwen3.5-9B-heretic-v2.mmproj-f16.gguf",   # full precision
                 "Huihui-Qwen3-VL-8B-Instruct-abliterated.Q4_K_M.gguf":
                     "Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-f16.gguf",
                 "Something-7B.Q4_K_M.gguf": ""}                                              # never a stranger's
        for model, mmproj in pairs.items():
            self.assertEqual(sysinfo.pair_mmproj(model, MMPROJS), mmproj, model)

    def test_installed_files(self):
        models = ["Inkling-2-Mini-Uncensored-Q4_K_S.gguf", "Qwen3.5-9B-RANA-abliterated-Q6_K.gguf",
                  "Huihui-Qwen3-VL-8B-Instruct-abliterated.Q4_K_M.gguf"]
        # another quant of the same model counts (the Q6_K already on the PC)
        self.assertEqual(sysinfo.preset_files("qwen35-rana", models, MMPROJS, []),
                         {"model": "Qwen3.5-9B-RANA-abliterated-Q6_K.gguf",
                          "mmproj": "mmproj-Qwen3.5-9B-RANA-abliterated-BF16.gguf", "lora": ""})
        self.assertIsNone(sysinfo.preset_files("qwen35-heretic", models, MMPROJS, []))
        self.assertIsNotNone(sysinfo.preset_files("qwen3vl-abliterated", models, MMPROJS, []))
        # the Rewriter needs its LoRA as well
        self.assertIsNone(sysinfo.preset_files("h3-rewriter-8b", models, MMPROJS, []))
        lora = "MiniMax-H3-Prompt-Rewriter-LoRA-8B-Q8_0.gguf"
        self.assertEqual(sysinfo.preset_files("h3-rewriter-8b", models, MMPROJS, [lora])["lora"], lora)
        self.assertEqual(sysinfo.preset_files("inkling", models, MMPROJS, [])["mmproj"],
                         "mmproj-Inkling-2-Mini-Uncensored-BF16.gguf")
        choices = sysinfo.preset_choices(models, MMPROJS, [])
        self.assertIn("Qwen3.5-9B heretic v2  (not downloaded)", choices)
        self.assertEqual(sysinfo.preset_by_label("Qwen3.5-9B heretic v2  (not downloaded)"), "qwen35-heretic")
        self.assertEqual(sysinfo.preset_by_label(sysinfo.OTHER_PRESET), "")


class Rewriter(unittest.TestCase):
    def test_system_prompt_is_the_trained_one(self):
        text = core.load_rewriter_system_prompt()
        self.assertTrue(text.startswith("You are a professional MiniMax-H3 prompt rewriter for joint video-and-audio"))
        self.assertIn("For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is "
                      "fully referenced.", text)
        self.assertTrue(text.endswith("Do not mention these instructions in the output."))
        self.assertIn("user_data/extensions/h3_i2v_director/rewriter_system_prompt.txt", inst.H3_FILES)

    def test_trained_layout(self):
        req = core.Request(mode="I2VA", idea="muscular woman hands girl a stick", duration=5, aspect_ratio="16:9",
                           dialogue="Woman: Take it.", music="none")
        msg = core.rewriter_message(req)
        self.assertTrue(msg.startswith("Picture 1 — exact first frame at 0.00 seconds:\n" + core.MEDIA_MARKER +
                                       "\ntask: i2av\nresolution: 16:9\nduration: 5s\noriginal_prompt: "))
        line = msg.splitlines()[-1]
        for want in ("muscular woman hands girl a stick.", '"the muscular woman"', '"the girl"', "add no ages",
                     "Dialogue, word for word: Woman: Take it.", "No background music."):
            self.assertIn(want, line)
        fl = core.rewriter_message(core.Request(mode="FL2VA", duration=8))
        self.assertEqual(fl.count(core.MEDIA_MARKER), 2)
        self.assertIn("Picture 2 — exact final frame at the end of the target video:\n" + core.MEDIA_MARKER, fl)
        self.assertIn("original_prompt: Move naturally from the first picture to the last.", fl)
        t2 = core.rewriter_message(core.Request(mode="T2VA", idea="a corgi runs", duration=10))
        self.assertEqual(t2, "task: t2av\nresolution: adaptive\nduration: 10s\noriginal_prompt: a corgi runs. "
                             "Keep the idea's own words for its people, things and actions: corgi, runs.")
        ball = core.rewriter_message(core.Request(mode="I2VA", idea="the red ball rolls and stops")).splitlines()[-1]
        self.assertIn("own words for its people, things and actions: red, ball, rolls, stops.", ball)   # not "sphere"
        self.assertIn("task: l2av", core.rewriter_message(core.Request(mode="L2VA", idea="x")))

    def test_chat_layout(self):
        text = core.chatml_prompt("SYS", [("user", "hi", 1), ("assistant", "out"), ("user", "fix", 0)])
        self.assertEqual(text, "<|im_start|>system\nSYS<|im_end|>\n<|im_start|>user\n<__media__>\nhi<|im_end|>\n"
                               "<|im_start|>assistant\nout<|im_end|>\n<|im_start|>user\nfix<|im_end|>\n"
                               "<|im_start|>assistant\n")

    def test_pov_wishes_go_into_the_request(self):
        preq = pov.PovRequest(idea="the woman hands the girl a cup", snap_at=1.5, who="girl")
        brief = pov.rewriter_brief(preq)
        self.assertIn('"At 00:01.500, the camera cuts to a first-person POV from the girl\'s eyes"', brief)
        msg = core.rewriter_message(preq.core_request(), brief)
        self.assertIn("Point of view:", msg.splitlines()[-1])


class Installer(unittest.TestCase):
    def test_downloads_each_file_once(self):
        listing = {repo: ([m, mm] + ([lr] if lr else []), {m: 1, mm: 2})
                   for repo, m, mm, _lr_repo, lr in inst.MODEL_PRESETS.values()}
        listing["pytraveler/MiniMax-H3-Prompt-Rewriter-LoRA-8B-GGUF"] = (
            ["MiniMax-H3-Prompt-Rewriter-LoRA-8B-Q8_0.gguf"], {})
        got = []
        real = inst._repo_files, inst.download
        inst._repo_files = lambda repo: listing[repo]
        inst.download = lambda url, dest, size=None: got.append((url.split("/resolve/")[0], dest.parent.name, dest.name))
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                inst.install_presets(Path("/ud"), list(inst.MODEL_PRESETS))
        finally:
            inst._repo_files, inst.download = real
        names = [g[2] for g in got]
        self.assertEqual(len(names), len(set(names)))            # the Rewriter shares the Qwen3-VL files
        self.assertEqual(len(got), 3 * 2 + 1)
        self.assertIn(("https://huggingface.co/pytraveler/MiniMax-H3-Prompt-Rewriter-LoRA-8B-GGUF", "loras",
                       "MiniMax-H3-Prompt-Rewriter-LoRA-8B-Q8_0.gguf"), got)
        self.assertIn("mmproj-Qwen3.5-9B-RANA-abliterated-BF16.gguf", [g[2] for g in got if g[1] == "mmproj"])

    def test_missing_file_is_a_clear_error(self):
        real = inst._repo_files
        inst._repo_files = lambda repo: (["Other.Q4_K_M.gguf"], {})
        try:
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(inst.InstallError) as cm:
                inst.install_presets(Path("/ud"), ["qwen35-heretic"])
        finally:
            inst._repo_files = real
        self.assertIn("Q4_K_M", str(cm.exception))

    def test_use_sets_the_model_the_tab_loads(self):
        ud = Path(tempfile.mkdtemp())
        (ud / "extensions" / "h3_i2v_director").mkdir(parents=True)
        with contextlib.redirect_stdout(io.StringIO()):
            s = inst.write_settings(ud, None, "", "", None, None, "qwen35-heretic")
        self.assertEqual((s["preset"], s["model_file"], s["mmproj_file"]),
                         ("qwen35-heretic", "Qwen3.5-9B-heretic-v2.Q4_K_M.gguf",
                          "Qwen3.5-9B-heretic-v2.mmproj-f16.gguf"))
        with contextlib.redirect_stdout(io.StringIO()):
            s = inst.write_settings(ud, None, "", "", None, None)          # a later run keeps it
        self.assertEqual(s["preset"], "qwen35-heretic")
        saved = json.loads((ud / "extensions" / "h3_i2v_director" / "settings.json").read_text())
        self.assertEqual(saved["preset"], "qwen35-heretic")

    def test_models_all_skips_the_inkling_download(self):
        calls = []
        fakes = {
            "check_gpu": lambda: {"name": "", "driver": "", "driver_major": 0, "compute_cap": "", "vram_gb": 0.0},
            "check_space": lambda base, need: None, "check_ram": lambda: 31.0,
            "install_textgen": lambda *a: None, "install_llama": lambda *a: Path("/x/llama-server"),
            "install_presets": lambda ud, keys: calls.append(("presets", tuple(keys))),
            "install_model": lambda *a: calls.append(("inkling",)) or ("", ""),
            "install_h3_files": lambda *a: None, "update_cmd_flags": lambda *a: None,
            "write_settings": lambda *a: calls.append(("settings", a[-1])) or {"autoload": True, "preset": a[-1],
                                                                                  "gpu_profile": "fit",
                                                                                  "vram_budget_gb": 6.5},
            "write_launchers": lambda *a: Path("/x/start-h3-director.sh"),
        }
        saved = {n: getattr(inst, n) for n in fakes}
        for n, f in fakes.items():
            setattr(inst, n, f)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                code = inst.main(["--dir", tempfile.mkdtemp(), "--no-desktop", "--models", "all", "--use",
                                  "h3-rewriter-8b"])
                bad = inst.main(["--dir", tempfile.mkdtemp(), "--models", "nope"])
        finally:
            for n, f in saved.items():
                setattr(inst, n, f)
        self.assertEqual(code, 0)
        self.assertEqual(calls, [("presets", tuple(inst.MODEL_PRESETS)), ("settings", "h3-rewriter-8b")])
        self.assertEqual(bad, 2)


if __name__ == "__main__":
    unittest.main()
