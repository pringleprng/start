"""The H3 I2V engine with stand-ins for TextGen: Chat uses the loaded model's own template."""

import importlib.util
import logging
import sys
import types
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "user_data" / "extensions" / "h3_i2v_director" / "script.py"


class ChatTemplate(unittest.TestCase):
    def setUp(self):
        self.saved = {n: sys.modules.get(n) for n in ("modules", "modules.shared", "modules.logging_colors",
                                                       "modules.chat", "gradio", "requests")}
        mods = types.ModuleType("modules")
        mods.__path__ = []
        shared = types.SimpleNamespace(model="server", model_name="Qwen.gguf", args=types.SimpleNamespace(),
                                       settings={"instruction_template_str": "QWEN"}, user_data_dir="/x")
        lc = types.ModuleType("modules.logging_colors")
        lc.logger = logging.getLogger("t")
        chat = types.ModuleType("modules.chat")
        self.seen = []

        def chatbot_wrapper(text, state, *a, **k):
            self.seen.append(state["instruction_template_str"])
            yield "reply"

        chat.chatbot_wrapper = chatbot_wrapper
        mods.shared, mods.chat = shared, chat
        sys.modules.update({"modules": mods, "modules.shared": shared, "modules.logging_colors": lc,
                            "modules.chat": chat, "gradio": types.ModuleType("gradio"),
                            "requests": types.ModuleType("requests")})
        spec = importlib.util.spec_from_file_location("h3_engine_t", SCRIPT)
        self.s = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.s)
        self.chat = chat

    def tearDown(self):
        for n, m in self.saved.items():
            if m is None:
                sys.modules.pop(n, None)
            else:
                sys.modules[n] = m

    def test_only_for_a_model_the_tabs_loaded(self):
        self.s._chat_uses_the_loaded_model()
        self.s._chat_uses_the_loaded_model()          # once only
        list(self.chat.chatbot_wrapper("hi", {"instruction_template_str": "ALPACA"}))
        self.s._loaded["model"] = "Qwen.gguf"
        list(self.chat.chatbot_wrapper("hi", {"instruction_template_str": "ALPACA"}))
        self.assertEqual(self.seen, ["ALPACA", "QWEN"])

    def test_history_keeps_only_valid_choices(self):
        comp = types.SimpleNamespace(choices=[("No music", "No music"), ("Describe it", "Describe it")])
        self.assertTrue(self.s._valid_choice(comp, "No music"))
        self.assertFalse(self.s._valid_choice(comp, "Let the model choose"))   # a label from an older version
        self.assertTrue(self.s._valid_choice(types.SimpleNamespace(), "any text"))
        group = types.SimpleNamespace(choices=[("Left", "Left"), ("Right", "Right")])
        self.assertTrue(self.s._valid_choice(group, ["Left"]))
        self.assertFalse(self.s._valid_choice(group, ["Up"]))


if __name__ == "__main__":
    unittest.main()
