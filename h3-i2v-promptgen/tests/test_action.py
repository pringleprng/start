"""Action reference picture: its action, read into words, goes into the request; the picture never reaches H3."""

import sys
import unittest
from pathlib import Path

EXT = Path(__file__).resolve().parents[1] / "user_data" / "extensions"
sys.path.insert(0, str(EXT / "h3_i2v_director"))

import h3_core as core  # noqa: E402

ACTION = "Both arms rise overhead, then she spins once to the left and bows."


class Request(unittest.TestCase):
    def test_action_is_a_requirement(self):
        msg = core.build_user_message(core.Request(mode="I2VA", idea="the woman dances", action=ACTION, n_images=1))
        line = next(ln for ln in msg.splitlines() if ln.startswith("- Action:"))
        self.assertIn(ACTION, line)
        self.assertIn("not part of the video", line)
        self.assertIn("never mention or describe the reference picture", line)
        self.assertIn("Picture 1", msg)          # the video still starts from Picture 1 only
        self.assertNotIn("<Picture 2>", msg)

    def test_no_action_no_line(self):
        msg = core.build_user_message(core.Request(mode="I2VA", idea="the woman dances", n_images=1))
        self.assertFalse(any(ln.startswith("- Action:") for ln in msg.splitlines()))

    def test_text_only_video(self):
        msg = core.build_user_message(core.Request(mode="T2VA", idea="a woman on a beach", action=ACTION))
        self.assertIn("- Action: The people in the video do this action", msg)

    def test_rewriter_gets_it_in_its_request(self):
        msg = core.rewriter_message(core.Request(mode="I2VA", idea="the woman dances", action=ACTION))
        self.assertEqual(msg.count(core.MEDIA_MARKER), 1)       # still only Picture 1
        self.assertIn(ACTION, msg.splitlines()[-1])

    def test_reading_prompt(self):
        self.assertIn("Do not describe who they are", core.ACTION_SYSTEM_PROMPT)
        self.assertIn("clothing", core.ACTION_SYSTEM_PROMPT)


class RewriterPictures(unittest.TestCase):
    """With the H3 Rewriter loaded, a plain request with a picture (Describe, Read action) gets its marker."""

    def test_marker_added_once(self):
        text = core.chatml_prompt("S", [("user", core.ACTION_MESSAGE, 1)])
        self.assertEqual(text.count(core.MEDIA_MARKER), 1)
        self.assertIn(core.MEDIA_MARKER + "\n" + core.ACTION_MESSAGE, text)
        two = core.chatml_prompt("S", [("user", core.build_describe_message(2), 2)])
        self.assertEqual(two.count(core.MEDIA_MARKER), 2)
        own = core.rewriter_message(core.Request(mode="I2VA", idea="x"))
        self.assertEqual(core.chatml_prompt("S", [("user", own, 1)]).count(core.MEDIA_MARKER), 1)
        self.assertEqual(core.chatml_prompt("S", [("user", "fix it", 0)]).count(core.MEDIA_MARKER), 0)


if __name__ == "__main__":
    unittest.main()
