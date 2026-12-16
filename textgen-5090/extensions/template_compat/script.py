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

4. Replies that stop too early. Qwen4 lists two end tokens: <|im_end|> (end
   of turn) and <|endoftext|>. Deep into a long reply it starts to pick
   <|endoftext|> mid-answer, so a webpage or long code stops half-written.
   That token is blocked for these templates; the turn still ends normally on
   <|im_end|>. (Reported in QwenLM/Qwen4 issue 26 and jundot/omlx issue 6141.)

5. Thinking that never ends, or ends the turn. After about 20K tokens of
   thinking Qwen4 can loop, or end its turn while still thinking, leaving no
   answer. The thinking is capped at params["thinking_budget"] tokens (0 = no
   cap; settings.yaml key template_compat-thinking_budget). At the cap, or if
   the turn ends inside the thinking, the thinking is closed with Qwen's own
   budget sentence and the model writes its answer.

Other templates (those without the tag or an effort list) are not affected.
"""

import re

from jinja2 import nodes
from jinja2.ext import Extension

from modules import chat, shared
from modules.logging_colors import logger

params = {
    # Most thinking a reply may use, in tokens (0 = no cap). Qwen4's thinking
    # breaks down past about 20K tokens.
    "thinking_budget": 16384,
}

THINK_START = "<think>"
THINK_END = "</think>"
# End-of-turn markers as llama-server sends them with --special.
END_MARKERS = ("<|im_end|>", "<|endoftext|>")
# Qwen's own sentence for closing thinking at a budget (Qwen3 docs).
BUDGET_MESSAGE = (
    "\n\nConsidering the limited time by the user, I have to give the solution "
    "based on the thinking directly now.\n" + THINK_END + "\n\n"
)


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


def _stopped(state):
    stop_event = state.get("stop_event")
    return bool(shared.stop_everything or (stop_event and stop_event.is_set()))


def _budget():
    try:
        return max(0, int(params.get("thinking_budget") or 0))
    except (TypeError, ValueError):
        return 0


def _end_of_turn(text):
    """Index of the first end-of-turn marker in text, or -1."""
    found = [i for i in (text.find(m) for m in END_MARKERS) if i >= 0]
    return min(found) if found else -1


def _eot_token_id(server):
    """<|endoftext|>'s token id, when the model has it as one token (Qwen)."""
    if not hasattr(server, "_template_compat_eot"):
        token = None
        try:
            ids = server.encode("<|endoftext|>", add_bos_token=False)
            if len(ids) == 1:
                token = int(ids[0])
        except Exception:
            pass
        server._template_compat_eot = token
    return server._template_compat_eot


def patch_llama_server():
    from modules.llama_cpp_server import LlamaServer

    if getattr(LlamaServer.prepare_payload, "_template_compat", False):
        return

    original_payload = LlamaServer.prepare_payload
    original_stream = LlamaServer.generate_with_streaming

    def prepare_payload(self, state):
        payload = original_payload(self, state)
        try:
            if is_compat_template(state.get("instruction_template_str", "")) and not state.get("ban_eos_token"):
                token = _eot_token_id(self)
                if token is not None:
                    bias = list(payload.get("logit_bias") or [])
                    if not any(entry and entry[0] == token for entry in bias):
                        # -100 = never pick it. Not false (-inf): llama.cpp
                        # refuses requests with a grammar while an end token
                        # is banned with -inf.
                        bias.append([token, -100])
                    payload["logit_bias"] = bias
        except Exception:
            pass
        return payload

    def generate_with_streaming(self, prompt, state):
        budget = _budget()
        try:
            active = (budget > 0 and isinstance(prompt, str)
                      and prompt.rstrip("\n").endswith(THINK_START)
                      and is_compat_template(state.get("instruction_template_str", "")))
        except Exception:
            active = False
        if not active:
            yield from original_stream(self, prompt, state)
            return

        # Pass 1: stream as usual, watching the thinking.
        text, chunks, close_thinking = "", 0, False
        inner = original_stream(self, prompt, state)
        try:
            for text in inner:
                cut = _end_of_turn(text)
                if THINK_END not in (text if cut < 0 else text[:cut]):
                    if cut >= 0:
                        # The turn ended inside the thinking: no answer yet.
                        text, close_thinking = text[:cut], True
                        break
                    chunks += 1
                    if chunks >= budget:
                        close_thinking = True
                        break
                elif cut >= 0:
                    # Normal end of turn: TextGen's stop strings cut the marker;
                    # <|endoftext|> is not one of them, so cut it here.
                    text = text[:cut]
                yield text
        finally:
            inner.close()  # also stops llama-server when we leave early

        if not close_thinking or _stopped(state):
            return

        # Pass 2: close the thinking and let the model answer.
        count = self.last_completion_token_count
        prefix = text + BUDGET_MESSAGE
        yield prefix
        state2 = dict(state)
        if not state.get("auto_max_new_tokens"):
            state2["max_new_tokens"] = max(1, int(state["max_new_tokens"]) - max(chunks, count))
        logger.info("template_compat: thinking closed (%s); writing the answer."
                    % ("budget of %d tokens reached" % budget if chunks >= budget else "the turn ended inside the thinking"))
        prompt_tokens = self.last_prompt_token_count
        inner = original_stream(self, prompt + prefix, state2)
        try:
            for more in inner:
                cut = _end_of_turn(more)
                yield prefix + (more if cut < 0 else more[:cut])
        finally:
            inner.close()
            self.last_prompt_token_count = prompt_tokens
            self.last_completion_token_count += count

    prepare_payload._template_compat = True
    generate_with_streaming._template_compat = True
    LlamaServer.prepare_payload = prepare_payload
    LlamaServer.generate_with_streaming = generate_with_streaming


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

    try:
        patch_llama_server()
    except Exception as exc:
        logger.warning(f"template_compat: early-stop and thinking-budget fixes not active ({exc}).")
