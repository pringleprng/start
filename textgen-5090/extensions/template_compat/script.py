"""
Chat-template compatibility for TextGen (installed by the TextGen 5090 build).

TextGen renders a model's chat template with its own Jinja2 environment
(modules.chat.jinja_env). Newer templates, such as Qwen4's, need three things it
doesn't do on its own:

1. The {% generation %} ... {% endgeneration %} tag. Hugging Face transformers
   uses it to mark the assistant's tokens for training; for chat it only renders
   its contents. llama.cpp ignores it the same way. Without this extension,
   TextGen stops with "Encountered unknown tag 'generation'".

2. A strict reasoning_effort check. TextGen always passes its own effort
   (low / medium / high, default medium), and passes low with thinking off for
   web searches. Qwen4's template accepts only xhigh / high / low / off and
   rejects any other value or combination. For templates with such a list
   (read from the template itself), a value it doesn't accept becomes the
   template's own default, and with thinking off the effort becomes 'off'.

3. Replies with nothing outside the thinking. Qwen4 sometimes ends its turn
   without closing its thinking, or closes it and writes nothing after it.
   TextGen then shows only a "Thinking..." block that never turns into an
   answer. For these templates, such a finished reply is shown as the answer
   (the saved history is not changed). Stopping a reply by hand keeps the
   thinking block.

Other templates (those without the tag or an effort list) are not affected.
"""

import re

from jinja2 import nodes
from jinja2.ext import Extension

from modules import chat, shared
from modules.logging_colors import logger


class GenerationTag(Extension):
    """{% generation %}...{% endgeneration %}: renders its body unchanged."""

    tags = {"generation"}

    def parse(self, parser):
        lineno = next(parser.stream).lineno
        body = parser.parse_statements(("name:endgeneration",), drop_needle=True)
        # A call block, like transformers' own, so scoping matches what template
        # authors test against.
        call = self.call_method("_generation_support", [], lineno=lineno)
        return nodes.CallBlock(call, [], [], body, lineno=lineno)

    def _generation_support(self, caller):
        return caller()


_GENERATION_TAG = re.compile(r"\{%-?\s*generation\s*-?%\}")
_EFFORT_LIST = re.compile(r"reasoning_effort\s+not\s+in\s*[(\[]([^)\]]*)[)\]]")


def allowed_efforts(template_str):
    """The reasoning efforts a template accepts, or None if it doesn't check."""
    match = _EFFORT_LIST.search(template_str or "")
    if not match:
        return None
    values = set(re.findall(r"['\"]([^'\"]+)['\"]", match.group(1)))
    return values or None


def fix_effort(kwargs, allowed):
    if "reasoning_effort" not in kwargs:
        return kwargs
    kwargs = dict(kwargs)
    effort = kwargs.get("reasoning_effort")
    thinking = kwargs.get("enable_thinking")
    if thinking is False:
        kwargs["reasoning_effort"] = "off" if "off" in allowed else None
    elif effort is not None and (effort not in allowed or (thinking and effort == "off")):
        kwargs["reasoning_effort"] = None  # the template's default
    return kwargs


class EffortSafeTemplate:
    """Wraps a compiled template; render() passes only efforts it accepts."""

    def __init__(self, template, allowed):
        self._template = template
        self._allowed = allowed

    def render(self, *args, **kwargs):
        return self._template.render(*args, **fix_effort(kwargs, self._allowed))

    def __getattr__(self, name):
        return getattr(self._template, name)


def is_compat_template(template_str):
    return bool(_GENERATION_TAG.search(template_str or "")) or allowed_efforts(template_str) is not None


def output_modifier(string, state, is_chat=False):
    """A finished reply whose text is all thinking: show that text as the answer."""
    try:
        if shared.stop_everything or not is_compat_template(state.get("instruction_template_str", "")):
            return string
        from modules.reasoning import extract_reasoning
        thinking, content = extract_reasoning(string, html_escaped=True)
        if thinking is not None and thinking.strip() and not (content or "").strip():
            return thinking.strip()
    except Exception:
        pass
    return string


def setup():
    try:
        env = chat.jinja_env
        if not any(isinstance(ext, GenerationTag) for ext in env.extensions.values()):
            env.add_extension(GenerationTag)

        if not getattr(chat.get_compiled_template, "_template_compat", False):
            original = chat.get_compiled_template

            def get_compiled_template(template_str):
                compiled = original(template_str)
                allowed = allowed_efforts(template_str)
                return EffortSafeTemplate(compiled, allowed) if allowed else compiled

            get_compiled_template._template_compat = True
            chat.get_compiled_template = get_compiled_template

        if hasattr(chat, "_template_cache"):
            chat._template_cache.clear()
    except Exception as exc:  # a TextGen update changed its internals
        logger.warning(f"template_compat: not active ({exc}). Qwen4 may not chat in TextGen; START-qwen4.bat still works.")
