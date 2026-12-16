"""Tests for the Bazzite installer's pure parts."""

import contextlib
import importlib.util
import io
import sys
import tempfile
import unittest
from pathlib import Path

_path = Path(__file__).resolve().parents[1] / "bazzite" / "install.py"
_spec = importlib.util.spec_from_file_location("h3_install", _path)
inst = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = inst
_spec.loader.exec_module(inst)


class ChooseFiles(unittest.TestCase):
    FILES = [
        "README.md",
        "Inkling-2-Mini-Uncensored-Q4_K_M.gguf",
        "Inkling-2-Mini-Uncensored-Q8_0.gguf",
        "UD-Inkling-2-Mini-Uncensored-Q4_K_M.gguf",
        "mmproj-Inkling-2-Mini-Uncensored-F16.gguf",
        "mmproj-Inkling-2-Mini-Uncensored-BF16.gguf",
    ]

    def test_plain_quant_and_bf16_projector(self):
        self.assertEqual(inst.choose_model_files(self.FILES, "Q4_K_M"),
                         (["Inkling-2-Mini-Uncensored-Q4_K_M.gguf"], "mmproj-Inkling-2-Mini-Uncensored-BF16.gguf"))

    def test_split_files(self):
        files = ["Q8_0/Inkling-Q8_0-00002-of-00002.gguf", "Q8_0/Inkling-Q8_0-00001-of-00002.gguf", "mmproj-F16.gguf"]
        self.assertEqual(inst.choose_model_files(files, "Q8_0"),
                         (["Q8_0/Inkling-Q8_0-00001-of-00002.gguf", "Q8_0/Inkling-Q8_0-00002-of-00002.gguf"],
                          "mmproj-F16.gguf"))

    def test_missing_quant(self):
        self.assertEqual(inst.choose_model_files(self.FILES, "IQ2_M"), ([], ""))


class AutoSize(unittest.TestCase):
    FILES = ["Inkling-Q4_K_M.gguf", "Inkling-Q3_K_M.gguf", "Inkling-IQ3_XXS.gguf", "Inkling-IQ2_M.gguf",
             "Q8_0/Inkling-Q8_0-00001-of-00002.gguf", "Q8_0/Inkling-Q8_0-00002-of-00002.gguf",
             "mmproj-Inkling-BF16.gguf", "README.md"]
    SIZES = {"Inkling-Q4_K_M.gguf": 16.0e9, "Inkling-Q3_K_M.gguf": 12.9e9, "Inkling-IQ3_XXS.gguf": 10.1e9,
             "Inkling-IQ2_M.gguf": 8.7e9, "Q8_0/Inkling-Q8_0-00001-of-00002.gguf": 14e9,
             "Q8_0/Inkling-Q8_0-00002-of-00002.gguf": 13.8e9, "mmproj-Inkling-BF16.gguf": 0.9e9, "README.md": 10}

    def test_limits(self):
        self.assertEqual(inst.auto_size_limit_gb(16), 11.0)
        self.assertEqual(inst.auto_size_limit_gb(32), inst.Q4_K_M_GB)
        self.assertEqual(inst.auto_size_limit_gb(8), 6.0)

    def test_16gb_ram_gets_iq3(self):
        parts, total = inst.choose_by_size(self.FILES, self.SIZES, int(inst.auto_size_limit_gb(16) * 1e9))
        self.assertEqual(parts, ["Inkling-IQ3_XXS.gguf"])

    def test_32gb_ram_gets_q4(self):
        parts, _ = inst.choose_by_size(self.FILES, self.SIZES, int(inst.auto_size_limit_gb(32) * 1e9))
        self.assertEqual(parts, ["Inkling-Q4_K_M.gguf"])

    def test_split_files_counted_together(self):
        parts, total = inst.choose_by_size(self.FILES, self.SIZES, int(30e9))
        self.assertEqual(len(parts), 2)
        self.assertEqual(total, 27.8e9)

    def test_nothing_small_enough(self):
        self.assertEqual(inst.choose_by_size(self.FILES, self.SIZES, int(5e9)), ([], 0))

    def test_mmproj(self):
        self.assertEqual(inst.choose_mmproj(["a-mmproj-F16.gguf", "mmproj-BF16.gguf", "x.gguf"]), "mmproj-BF16.gguf")
        self.assertEqual(inst.choose_mmproj(["x.gguf"]), "")


def _asset(name):
    return {"name": name, "size": 1, "browser_download_url": "https://example.invalid/" + name}


class PickReleases(unittest.TestCase):
    LLAMA = [
        {"tag_name": "b12657", "assets": [_asset("llama-b12657-bin-win-cpu-x64.zip")]},  # Linux files not built yet
        {"tag_name": "b12655", "assets": [_asset("llama-b12655-bin-ubuntu-cuda-12.8-x64.tar.gz"),
                                          _asset("cudart-llama-b12655-bin-ubuntu-cuda-12.8-x64.tar.gz"),
                                          _asset("llama-b12655-bin-ubuntu-cuda-13.5-x64.tar.gz")]},
        {"tag_name": "b12654", "assets": [_asset("llama-b12654-bin-ubuntu-cuda-12.8-x64.tar.gz")]},  # no runtime
        {"tag_name": "v1.0.0", "assets": []},
        {"tag_name": "b12638", "assets": [_asset("llama-b12638-bin-ubuntu-cuda-12.8-x64.tar.gz"),
                                          _asset("cudart-llama-b12638-bin-ubuntu-cuda-12.8-x64.tar.gz")]},
    ]

    def test_llama_newest_complete_build(self):
        name, main, runtime = inst.pick_llama_release(self.LLAMA)
        self.assertEqual(name, "b12655")
        self.assertEqual(main["name"], "llama-b12655-bin-ubuntu-cuda-12.8-x64.tar.gz")
        self.assertEqual(runtime["name"], "cudart-llama-b12655-bin-ubuntu-cuda-12.8-x64.tar.gz")

    def test_llama_cuda13_when_a_release_has_no_cuda12_files(self):
        rels = [{"tag_name": "b12700", "assets": [_asset("llama-b12700-bin-ubuntu-cuda-13.5-x64.tar.gz"),
                                                   _asset("cudart-llama-b12700-bin-ubuntu-cuda-13.5-x64.tar.gz")]}]
        self.assertEqual(inst.pick_llama_release(rels)[1]["name"], "llama-b12700-bin-ubuntu-cuda-13.5-x64.tar.gz")
        self.assertEqual(inst.pick_llama_release(rels, inst.llama_cuda_majors(570)), ("", None, None))
        self.assertEqual(inst.llama_cuda_majors(615), ("12", "13"))

    def test_llama_looks_back_past_the_first_page(self):
        # b12819 to b12676 have no files yet (more than a page); b12675 has them
        pages = {1: [{"tag_name": f"b{n}", "assets": []} for n in range(12819, 12719, -1)],
                 2: [{"tag_name": f"b{n}", "assets": []} for n in range(12719, 12675, -1)] + [self.LLAMA[1] | {
                     "tag_name": "b12675", "assets": [_asset("llama-b12675-bin-ubuntu-cuda-12.8-x64.tar.gz"),
                                                      _asset("cudart-llama-b12675-bin-ubuntu-cuda-12.8-x64.tar.gz")]}]}
        asked = []
        real = inst.releases
        inst.releases = lambda repo, tag="latest", page=1, per_page=30, pre=False: asked.append(page) or pages.get(page, [])
        try:
            name, main, _, _ = inst.find_llama_release("latest", ("12", "13"))
        finally:
            inst.releases = real
        self.assertEqual((name, asked), ("b12675", [1, 2]))
        self.assertEqual(main["name"], "llama-b12675-bin-ubuntu-cuda-12.8-x64.tar.gz")

    def test_llama_known_good_build_when_the_list_shows_none(self):
        real = inst.releases
        for fake in (lambda *a, **k: [], lambda *a, **k: (_ for _ in ()).throw(inst.InstallError("GitHub refused"))):
            inst.releases = fake
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    name, main, runtime = inst.choose_llama("latest", ("12", "13"))
            finally:
                inst.releases = real
            self.assertEqual(name, "b12675")
            self.assertEqual(main["browser_download_url"], "https://github.com/ggml-org/llama.cpp/releases/download/"
                                                           "b12675/llama-b12675-bin-ubuntu-cuda-12.8-x64.tar.gz")
            self.assertEqual(runtime["name"], "cudart-llama-b12675-bin-ubuntu-cuda-12.8-x64.tar.gz")
        self.assertEqual(inst.known_good_llama(("13",))[1]["name"], "llama-b12675-bin-ubuntu-cuda-13.5-x64.tar.gz")

    def test_llama_never_older_than_the_inkling_fixes(self):
        old = [r for r in self.LLAMA if r["tag_name"] in ("b12638", "v1.0.0")]
        self.assertEqual(inst.pick_llama_release(old), ("", None, None))
        self.assertGreaterEqual(inst.MIN_LLAMA_BUILD, 12653)

    def test_textgen_skips_release_without_linux_package(self):
        rels = [{"tag_name": "v5.0", "assets": [_asset("textgen-portable-5.0-windows-cuda13.1.zip")]},
                {"tag_name": "v4.9", "assets": [_asset("textgen-portable-4.9-linux-cuda12.4.tar.gz"),
                                                _asset("textgen-portable-4.9-linux-cuda13.1.zip")]}]
        rel, asset = inst.pick_textgen_release(rels, "13.1")
        self.assertEqual((rel["tag_name"], asset["name"]), ("v4.9", "textgen-portable-4.9-linux-cuda13.1.zip"))
        rel, asset = inst.pick_textgen_release(rels, "12.4")
        self.assertEqual(asset["name"], "textgen-portable-4.9-linux-cuda12.4.tar.gz")
        self.assertEqual(inst.pick_textgen_release(rels[:1], "13.1"), (None, None))


class Zip(unittest.TestCase):
    def test_keeps_exec_bit_and_symlinks_and_refuses_escape(self):
        import stat
        import zipfile
        d = Path(tempfile.mkdtemp())
        archive = d / "t.zip"
        with zipfile.ZipFile(archive, "w") as z:
            info = zipfile.ZipInfo("textgen-4.9/textgen")
            info.external_attr = (stat.S_IFREG | 0o755) << 16
            z.writestr(info, "#!/bin/sh\necho hi\n")
            link = zipfile.ZipInfo("textgen-4.9/run")
            link.external_attr = (stat.S_IFLNK | 0o777) << 16
            z.writestr(link, "textgen")
            z.writestr("textgen-4.9/user_data/a.txt", "a")
        out = d / "out"
        out.mkdir()
        inst.extract_zip(archive, out)
        self.assertTrue((out / "textgen-4.9/textgen").stat().st_mode & stat.S_IXUSR)
        self.assertTrue((out / "textgen-4.9/run").is_symlink())
        self.assertEqual((out / "textgen-4.9/user_data/a.txt").read_text(), "a")
        bad = d / "bad.zip"
        with zipfile.ZipFile(bad, "w") as z:
            z.writestr("../escape.txt", "x")
        with self.assertRaises(inst.InstallError):
            inst.extract_zip(bad, out)
        self.assertFalse((d / "escape.txt").exists())


class Download(unittest.TestCase):
    """A connection that drops mid-file must resume (Range request), not crash the installer."""

    def test_resumes_after_cut_off_reads(self):
        import http.server
        import threading

        data = bytes(range(256)) * 4096  # 1 MiB
        state = {"calls": 0, "ranges": []}

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                state["calls"] += 1
                rng = self.headers.get("Range")
                state["ranges"].append(rng)
                start = int(rng.split("=")[1].split("-")[0]) if rng else 0
                body = data[start:]
                self.send_response(206 if rng else 200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if state["calls"] < 3:   # the first two answers stop early: http.client.IncompleteRead
                    self.wfile.write(body[: len(body) // 3])
                    self.wfile.flush()
                    self.close_connection = True
                    self.connection.shutdown(2)
                    return
                self.wfile.write(body)

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        old_sleep = inst.time.sleep
        inst.time.sleep = lambda s: None
        try:
            dest = Path(tempfile.mkdtemp()) / "file.bin"
            inst.download(f"http://127.0.0.1:{srv.server_address[1]}/f", dest, len(data))
        finally:
            inst.time.sleep = old_sleep
            srv.shutdown()
            srv.server_close()
        self.assertEqual(dest.read_bytes(), data)
        self.assertEqual(state["calls"], 3)
        self.assertIsNone(state["ranges"][0])
        self.assertTrue(all(r and r.startswith("bytes=") for r in state["ranges"][1:]))

    def test_missing_file_is_a_clear_error(self):
        import http.server
        import threading

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                self.send_response(404)
                self.end_headers()

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            with self.assertRaises(inst.InstallError):
                inst.download(f"http://127.0.0.1:{srv.server_address[1]}/x", Path(tempfile.mkdtemp()) / "x", 10)
        finally:
            srv.shutdown()
            srv.server_close()


class DesktopEntry(unittest.TestCase):
    def test_plain_path_unquoted(self):
        self.assertEqual(inst.desktop_quote("/home/u/AI/textgen/start-h3-director.sh"),
                         "/home/u/AI/textgen/start-h3-director.sh")

    def test_spaces_and_specials_follow_the_spec(self):
        self.assertEqual(inst.desktop_quote("/home/my user/s.sh"), '"/home/my user/s.sh"')
        # quote rule: \" \$ ; string rule doubles the backslash; % becomes %%
        self.assertEqual(inst.desktop_quote('/a"b/$x/100%/s.sh'), '"/a\\\\"b/\\\\$x/100%%/s.sh"')


class Settings(unittest.TestCase):
    def _ud(self):
        ud = Path(tempfile.mkdtemp())
        (ud / "extensions" / "h3_i2v_director").mkdir(parents=True)
        return ud

    def test_first_install_defaults(self):
        s = inst.write_settings(self._ud(), Path("/x/llama-b12675/llama-server"), "M.gguf", "P.gguf", None, None)
        self.assertEqual((s["gpu_profile"], s["vram_budget_gb"], s["autoload"], s["ctx_size"]), ("fit", 6.5, True, 12288))
        self.assertEqual((s["model_file"], s["mmproj_file"]), ("M.gguf", "P.gguf"))

    def test_rerun_keeps_choices_made_in_the_tab(self):
        import json
        ud = self._ud()
        inst.write_settings(ud, Path("/x/old/llama-server"), "M.gguf", "P.gguf", None, None)
        f = ud / "extensions" / "h3_i2v_director" / "settings.json"
        f.write_text(json.dumps(dict(json.loads(f.read_text()), vram_budget_gb=5.0, autoload=False, gpu_profile="full")))
        s = inst.write_settings(ud, Path("/x/new/llama-server"), "M.gguf", "", None, None)
        self.assertEqual((s["gpu_profile"], s["vram_budget_gb"], s["autoload"]), ("full", 5.0, False))
        self.assertEqual(s["llama_server_path"], "/x/new/llama-server")   # the new llama.cpp is always used
        self.assertEqual(s["mmproj_file"], "P.gguf")                       # not cleared when skipped

    def test_options_given_on_purpose_win(self):
        ud = self._ud()
        inst.write_settings(ud, Path("/x/llama-server"), "M.gguf", "P.gguf", "full", None)
        s = inst.write_settings(ud, Path("/x/llama-server"), "M.gguf", "P.gguf", "fit", 7.0)
        self.assertEqual((s["gpu_profile"], s["vram_budget_gb"]), ("fit", 7.0))


class FinishesTheRest(unittest.TestCase):
    """A failed llama.cpp or model step must not leave the user without TextGen, the tabs and the start script."""

    def test_model_and_llama_failures_still_install_the_tabs(self):
        calls = []
        saved = {}
        fakes = {
            "check_gpu": lambda: {"name": "", "driver": "", "driver_major": 0, "compute_cap": "", "vram_gb": 0.0},
            "check_space": lambda base, need: None,
            "check_ram": lambda: 16.0,
            "install_textgen": lambda *a: calls.append("textgen"),
            "install_llama": lambda *a: (_ for _ in ()).throw(inst.InstallError("no release yet")),
            "install_model": lambda *a: (_ for _ in ()).throw(inst.InstallError("repository not reachable")),
            "install_h3_files": lambda *a: calls.append("tabs"),
            "update_cmd_flags": lambda *a: calls.append("flags"),
            "write_settings": lambda *a: (calls.append("settings"), {"gpu_profile": "fit", "vram_budget_gb": 6.5,
                                                                      "autoload": True})[1],
            "write_launchers": lambda *a: (calls.append("launchers"), Path("/x/start-h3-director.sh"))[1],
        }
        for name, fake in fakes.items():
            saved[name] = getattr(inst, name)
            setattr(inst, name, fake)
        try:
            code = inst.main(["--dir", tempfile.mkdtemp(), "--no-desktop"])
        finally:
            for name, real in saved.items():
                setattr(inst, name, real)
        self.assertEqual(code, 1)
        self.assertEqual(calls, ["textgen", "tabs", "flags", "settings", "launchers"])

    def test_settings_without_a_new_llama_server_keep_the_old_path(self):
        import json
        ud = Path(tempfile.mkdtemp())
        (ud / "extensions" / "h3_i2v_director").mkdir(parents=True)
        inst.write_settings(ud, Path("/x/llama-b12675/llama-server"), "M.gguf", "P.gguf", None, None)
        s = inst.write_settings(ud, None, "", "", None, None)
        self.assertEqual(s["llama_server_path"], "/x/llama-b12675/llama-server")
        ud2 = Path(tempfile.mkdtemp())
        (ud2 / "extensions" / "h3_i2v_director").mkdir(parents=True)
        self.assertNotIn("llama_server_path", inst.write_settings(ud2, None, "", "", None, None))


class KeepsEditedRules(unittest.TestCase):
    """The rules files are the user's to edit: an update keeps an edited one and puts its version next to it."""

    def install(self, ud):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            inst.install_h3_files(ud, "x/y", "main")
        return out.getvalue()

    def test_edit_kept_new_version_beside_it(self):
        import json
        ud = Path(tempfile.mkdtemp())
        self.install(ud)
        rules = ud / "extensions" / "h3_i2v_director" / "system_prompt.md"
        shipped = rules.read_bytes()
        manifest = ud / "extensions" / inst.MANIFEST
        self.assertEqual(set(json.loads(manifest.read_text())), set(inst.RULE_FILES))
        self.assertEqual(len(inst.RULE_FILES), 3)

        rules.write_text("my own rules\n")
        out = self.install(ud)  # same version again: the edit stays, nothing beside it
        self.assertEqual(rules.read_text(), "my own rules\n")
        self.assertFalse(rules.with_name("system_prompt.md.new").exists())
        self.assertIn("kept your edited system_prompt.md", out)

        data = json.loads(manifest.read_text())  # as if an older version had been installed
        data["user_data/extensions/h3_i2v_director/system_prompt.md"] = "0" * 64
        manifest.write_text(json.dumps(data))
        self.install(ud)
        self.assertEqual(rules.read_text(), "my own rules\n")
        self.assertEqual(rules.with_name("system_prompt.md.new").read_bytes(), shipped)

        rules.write_bytes(shipped)  # back to the shipped text: updated normally again
        self.install(ud)
        self.assertFalse(rules.with_name("system_prompt.md.new").exists())

    def test_install_from_before_tracking_keeps_a_copy(self):
        ud = Path(tempfile.mkdtemp())
        rules = ud / "extensions" / "h3_pov_eyes" / "pov_system_prompt.md"
        rules.parent.mkdir(parents=True)
        rules.write_text("old or edited rules\n")
        out = self.install(ud)
        self.assertEqual(rules.with_name("pov_system_prompt.md.bak").read_text(), "old or edited rules\n")
        self.assertNotEqual(rules.read_text(), "old or edited rules\n")
        self.assertIn("saved as pov_system_prompt.md.bak", out)

    def test_banned_words_file_is_never_shipped(self):
        self.assertFalse(any("banned" in f for f in inst.H3_FILES))


class CmdFlags(unittest.TestCase):
    def _run(self, text):
        d = Path(tempfile.mkdtemp())
        (d / "CMD_FLAGS.txt").write_text(text)
        inst.update_cmd_flags(d)
        return [ln for ln in (d / "CMD_FLAGS.txt").read_text().splitlines() if ln and not ln.startswith("#")]

    def test_adds_extension(self):
        self.assertEqual(self._run("# comment\n"), ["--extensions h3_i2v_director h3_pov_eyes fooocus_inpaint"])

    def test_extends_existing_list_and_drops_model(self):
        out = self._run("--listen --extensions gallery --api\n--model Foo.gguf --ctx-size 8192\n")
        self.assertEqual(out, ["--listen --extensions gallery h3_i2v_director h3_pov_eyes fooocus_inpaint --api", "--ctx-size 8192"])

    def test_idempotent(self):
        once = self._run("--extensions h3_i2v_director\n")
        self.assertEqual(once, ["--extensions h3_i2v_director h3_pov_eyes fooocus_inpaint"])
        self.assertEqual(self._run("--extensions h3_i2v_director h3_pov_eyes fooocus_inpaint\n"),
                         ["--extensions h3_i2v_director h3_pov_eyes fooocus_inpaint"])


if __name__ == "__main__":
    unittest.main()


class Cleanup(unittest.TestCase):
    """Updates remove what older versions left behind, and the archives once everything is unpacked."""

    def test_leftovers_go_and_the_rest_stays(self):
        import contextlib
        import io
        ud = Path(tempfile.mkdtemp())
        for rel in inst.LEFTOVERS:
            path = ud / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            if rel.startswith("logs/"):
                path.mkdir()
                (path / "20261101-1200_I2VA_5s.txt").write_text("old prompt")
            else:
                path.write_text("old")
        keep = [ud / "extensions" / "h3_i2v_director" / "settings.json", ud / "logs" / "chat.json",
                ud / "tab-history" / "i2v.json", ud / "extensions" / "h3_i2v_director" / "system_prompt.md"]
        for path in keep:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("mine")
        with contextlib.redirect_stdout(io.StringIO()):
            inst.remove_leftovers(ud)
        self.assertEqual([rel for rel in inst.LEFTOVERS if (ud / rel).exists()], [])
        self.assertTrue(all(p.read_text() == "mine" for p in keep))

    def test_only_what_the_tabs_use_is_installed(self):
        names = {Path(f).name for f in inst.H3_FILES}
        self.assertNotIn("h3_selftest.py", names)
        self.assertFalse(any(f.endswith(".yaml") for f in inst.H3_FILES))
        for f in inst.H3_FILES:
            self.assertTrue((Path(__file__).resolve().parents[1] / f).exists(), f)


class SmallerModels(unittest.TestCase):
    """The model list's Q4 files replace the Q5 ones earlier versions downloaded, never before they are there."""

    def test_old_quant_goes_only_when_the_new_one_is_there(self):
        import contextlib
        import io
        ud = Path(tempfile.mkdtemp())
        (ud / "models").mkdir()
        for old in inst.REPLACED:
            (ud / old).write_text("q5")
        new = next(iter(inst.REPLACED.values()))
        (ud / new).write_text("q4")
        with contextlib.redirect_stdout(io.StringIO()):
            inst.remove_replaced(ud)
        first, *rest = inst.REPLACED
        self.assertFalse((ud / first).exists())
        self.assertTrue(all((ud / old).exists() for old in rest))      # their Q4 is not there yet

    def test_the_list_uses_q4(self):
        for repo, model, mmproj, _lr, _l in inst.MODEL_PRESETS.values():
            self.assertIn("Q4_K_M", model)
            self.assertRegex(mmproj.lower(), "bf16|f16")              # full-precision vision stays
            self.assertIn("models/" + model, inst.REPLACED.values())
