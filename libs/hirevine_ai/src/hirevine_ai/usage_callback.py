"""The LangChain side of metering (hirevine_ai.usage), loaded only when a model is built."""

from __future__ import annotations

from typing import Any

from langchain_core.callbacks import AsyncCallbackHandler
from langchain_core.outputs import LLMResult

from hirevine_ai.usage import record, tokens_of


class UsageCallback(AsyncCallbackHandler):
    """Attached to every model the factory builds: adds each finished call to the current meter."""

    def __init__(self, task: str, model: str) -> None:
        self.task = task
        self.model = model

    async def on_llm_end(self, response: LLMResult, **kwargs: Any) -> None:
        inp, out = tokens_of(response)
        record(self.task, self.model, inp, out)
