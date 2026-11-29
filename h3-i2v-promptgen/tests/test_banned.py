"""The user's own banned words: parsed from their file, told to the model, checked in every tab's answer."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "user_data" / "extensions"
sys.path.insert(0, str(EXT / "h3_i2v_director"))
sys.path.insert(0, str(EXT / "h3_pov_eyes"))
sys.path.insert(0, str(EXT / "fooocus_inpaint"))

import fooocus_core as fc  # noqa: E402
import h3_core as core  # noqa: E402
import pov_core as pov  # noqa: E402


class Parse(unittest.TestCase):
    def test_lines_commas_comments_duplicates(self):
        text = "cinematic\nslow   motion, glow*\n# my list\nCinematic\n\n *  \nlens flare # too much"
        self.assertEqual(core.parse_banned(text), ["cinematic", "slow motion", "glow*", "lens flare"])

    def test_empty(self):
        self.assertEqual(core.parse_banned(""), [])
        self.assertEqual(core.parse_banned(None), [])


class Hits(unittest.TestCase):
    def test_whole_words_any_case(self):
        words = ["art", "slow motion"]
        self.assertEqual(core.banned_hits("She starts to walk in Slow\n Motion.", words), ["slow motion"])
        self.assertEqual(core.banned_hits("A piece of ART on the wall.", words), ["art"])
        self.assertEqual(core.banned_hits("The party starts.", words), [])

    def test_star_matches_longer_words(self):
        self.assertEqual(core.banned_hits("the glowing lamp", ["glow*"]), ["glow*"])
        self.assertEqual(core.banned_hits("the glow", ["glow*"]), ["glow*"])
        self.assertEqual(core.banned_hits("a bright lamp", ["glow*"]), [])

    def test_user_dialogue_is_not_checked(self):
        text = 'The woman (S1) says: <d>[English] This is cinematic!</d> The light is cinematic.'
        self.assertEqual(core.banned_hits(text.split(" The light")[0], ["cinematic"]), [])
        self.assertEqual(core.banned_hits(text, ["cinematic"]), ["cinematic"])
        self.assertEqual(core.banned_hits("<d>[English] cinematic</d>", ["cinematic"], dialogue=False), ["cinematic"])


class TellAndCheck(unittest.TestCase):
    def test_requirement_goes_under_requirements(self):
        req = core.Request(mode="I2VA", idea="the woman waves", duration=5)
        message = core.add_banned_requirement(core.build_user_message(req), ["cinematic", "glow*"])
        head, rest = message.split("REQUIREMENTS:\n", 1)
        self.assertTrue(rest.startswith("- Never use these words or phrases anywhere in your answer, use other "
                                        "words: cinematic; glow…."))
        self.assertEqual(core.add_banned_requirement("abc", []), "abc")

    def test_every_tab_message_has_the_place(self):
        preq = pov.PovRequest(idea="she looks at the door")
        freq = fc.InpaintRequest(idea="red jacket")
        for message in (pov.build_user_message(preq), fc.build_user_message(freq)):
            self.assertIn("- Never use these words", core.add_banned_requirement(message, ["x"]).split("REQUIREMENTS:")[1])

    def test_check_asks_for_a_rewrite(self):
        bad = core.banned_check("A cinematic shot of the glowing sea.", ["cinematic", "glow*", "fog"])
        self.assertFalse(bad.ok)
        self.assertTrue(bad.repair)
        self.assertIn('"cinematic", "glow*"', bad.message)
        self.assertNotIn("fog", bad.message)
        self.assertIn("Banned words in the prompt", core.build_fix_message([], [bad]))
        self.assertTrue(core.banned_check("A calm sea.", ["cinematic"]).ok)


class PerTabFile(unittest.TestCase):
    """Each tab's banned words live next to its rules; the first read copies the old shared list in."""

    def test_file_next_to_rules_seeded_from_old_list(self):
        import importlib.util
        import logging
        import tempfile
        import types
        ud, tab = Path(tempfile.mkdtemp()), Path(tempfile.mkdtemp())
        (ud / "h3_banned_words.txt").write_text("cinematic\nglow*\n")
        shared = types.SimpleNamespace(user_data_dir=str(ud), model=None, settings={}, args=types.SimpleNamespace())
        mods = types.ModuleType("modules")
        mods.shared = shared
        lc = types.ModuleType("modules.logging_colors")
        lc.logger = logging.getLogger("t")
        saved = {n: sys.modules.get(n) for n in ("modules", "modules.shared", "modules.logging_colors", "gradio",
                                                 "requests")}
        sys.modules.update({"modules": mods, "modules.shared": shared, "modules.logging_colors": lc,
                            "gradio": types.ModuleType("gradio"), "requests": types.ModuleType("requests")})
        try:
            spec = importlib.util.spec_from_file_location("h3_script_t", EXT / "h3_i2v_director" / "script.py")
            s = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(s)
            self.assertEqual(s.banned_words(tab), ["cinematic", "glow*"])
            text = (tab / "banned_words.txt").read_text()
            self.assertTrue(text.startswith("# Banned words for this tab"))
            s.save_banned_words("fog", tab)
            self.assertEqual(s.banned_words(tab), ["fog"])
            other = Path(tempfile.mkdtemp())
            self.assertEqual(s.banned_words(other), ["cinematic", "glow*"])  # every tab starts from the old list
        finally:
            for n, m in saved.items():
                if m is None:
                    sys.modules.pop(n, None)
                else:
                    sys.modules[n] = m


if __name__ == "__main__":
    unittest.main()
