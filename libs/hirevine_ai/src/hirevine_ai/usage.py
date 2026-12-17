"""Metering model calls for the daily AI budgets.

A service wraps one piece of AI work (one graph run) in `metering()`. Every model the factory builds
carries a LangChain callback that adds the call's token counts, as the provider reports them in the
standard `usage_metadata`, to the meter of the work in progress. The service then publishes the meter's
summary as `ai.usage.recorded`, and the plan service prices it (`MODEL_PRICES`) and counts it against the
budgets. Nothing here is provider-specific; a provider that reports no usage is counted by an estimate
from the text length, so a budget still moves.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager, suppress
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from langchain_core.callbacks import AsyncCallbackHandler
from langchain_core.outputs import LLMResult

CHARS_PER_TOKEN = 4


@dataclass
class Meter:
    """Model calls made during one piece of work: (task, model) -> calls and tokens."""

    totals: dict[tuple[str, str], list[int]] = field(default_factory=dict)

    def add(self, task: str, model: str, input_tokens: int, output_tokens: int) -> None:
        t = self.totals.setdefault((task, model), [0, 0, 0])
        t[0] += 1
        t[1] += max(0, int(input_tokens))
        t[2] += max(0, int(output_tokens))

    @property
    def calls(self) -> int:
        return sum(t[0] for t in self.totals.values())

    def items(self) -> list[dict[str, Any]]:
        """The `items` of an `ai.usage.recorded` event."""
        return [{"task": task, "model": model, "calls": c, "input_tokens": i, "output_tokens": o}
                for (task, model), (c, i, o) in sorted(self.totals.items())]


_meter: ContextVar[Meter | None] = ContextVar("hirevine_ai_meter", default=None)


@contextmanager
def metering() -> Iterator[Meter]:
    """Collect the model calls made inside this block (including in tasks it starts)."""
    meter = Meter()
    token = _meter.set(meter)
    try:
        yield meter
    finally:
        # Closed from another context (a stream the client left): nothing to restore.
        with suppress(ValueError):
            _meter.reset(token)


def record(task: str, model: str, input_tokens: int, output_tokens: int) -> None:
    if (meter := _meter.get()) is not None:
        meter.add(task, model, input_tokens, output_tokens)


def estimate_tokens(text: str) -> int:
    return max(1, len(text) // CHARS_PER_TOKEN)


def tokens_of(result: LLMResult) -> tuple[int, int]:
    """(input, output) tokens from a LangChain result: the standard usage_metadata first, then the
    OpenAI-style token_usage, then an estimate from the generated text."""
    inp = out = 0
    found = False
    for gens in result.generations:
        for g in gens:
            usage = getattr(getattr(g, "message", None), "usage_metadata", None)
            if usage:
                inp += int(usage.get("input_tokens", 0))
                out += int(usage.get("output_tokens", 0))
                found = True
    if not found:
        usage = (result.llm_output or {}).get("token_usage") or {}
        if usage:
            inp, out = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
            found = True
    if not found:
        out = sum(estimate_tokens(getattr(g, "text", "") or "") for gens in result.generations for g in gens)
    return inp, out


class UsageCallback(AsyncCallbackHandler):
    """Attached to every model the factory builds: adds each finished call to the current meter."""

    def __init__(self, task: str, model: str) -> None:
        self.task = task
        self.model = model

    async def on_llm_end(self, response: LLMResult, **kwargs: Any) -> None:
        inp, out = tokens_of(response)
        record(self.task, self.model, inp, out)
