"""A fake chat model that answers by output schema (ported from v1's fake OpenRouter, ADR 0007).

With `with_structured_output(Schema)` it returns a valid instance built from the schema's fields:
scripted answers first (`FakeChatModel.script(Schema, {...})`), then a responder registered for the
schema (`FakeChatModel.respond(Schema, fn)`, which reads the prompt and returns field values: services
use it for a useful offline mode), otherwise defaults per field type.
Without a schema it echoes a short canned reply. Deterministic, no network.
"""

from __future__ import annotations

import types
import typing
from collections import defaultdict, deque
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime
from enum import Enum
from typing import Any, ClassVar
from uuid import UUID

from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.runnables import Runnable, RunnableLambda
from pydantic import BaseModel

from hirevine_ai.usage import estimate_tokens, record


def sample(tp: Any) -> Any:
    """A deterministic value of type `tp`."""
    origin = typing.get_origin(tp)
    if origin in (typing.Union, types.UnionType):
        args = [a for a in typing.get_args(tp) if a is not type(None)]
        return sample(args[0]) if args else None
    if origin is typing.Literal:
        return typing.get_args(tp)[0]
    if origin in (list, Sequence, tuple, set):
        args = typing.get_args(tp)
        return [sample(args[0])] if args else []
    if origin is dict:
        return {}
    if isinstance(tp, type):
        if issubclass(tp, BaseModel):
            return build(tp)
        if issubclass(tp, Enum):
            return next(iter(tp))
        if issubclass(tp, bool):
            return True
        if issubclass(tp, int):
            return 1
        if issubclass(tp, float):
            return 0.5
        if issubclass(tp, str):
            return "fake"
        if issubclass(tp, UUID):
            return UUID(int=1)
        if issubclass(tp, datetime):
            return datetime(2026, 1, 1, tzinfo=UTC)
        if issubclass(tp, date):
            return date(2026, 1, 1)
    return None


def build[T: BaseModel](schema: type[T], overrides: dict[str, Any] | None = None) -> T:
    values: dict[str, Any] = dict(overrides or {})
    for name, field in schema.model_fields.items():
        if field.is_required() and name not in values:  # sampled only when the answer doesn't give it
            values[name] = sample(field.annotation)
    return schema.model_validate(values)


class FakeChatModel(BaseChatModel):
    scripts: ClassVar[dict[str, deque[dict[str, Any]]]] = defaultdict(deque)
    responders: ClassVar[dict[str, Callable[[list[BaseMessage]], dict[str, Any]]]] = {}
    calls: ClassVar[list[tuple[str, list[BaseMessage]]]] = []
    #: The task this instance answers for, so its calls are metered like a real model's.
    task: str = ""

    @classmethod
    def script(cls, schema: type[BaseModel], *answers: dict[str, Any]) -> None:
        cls.scripts[schema.__name__].extend(answers)

    @classmethod
    def respond(cls, schema: type[BaseModel], fn: Callable[[list[BaseMessage]], dict[str, Any]]) -> None:
        cls.responders[schema.__name__] = fn

    @classmethod
    def reset(cls) -> None:
        cls.scripts.clear()
        cls.calls.clear()

    @property
    def _llm_type(self) -> str:
        return "hirevine-fake"

    def _generate(self, messages: list[BaseMessage], stop: list[str] | None = None,
                  run_manager: CallbackManagerForLLMRun | None = None, **kwargs: Any) -> ChatResult:
        self.calls.append(("text", messages))
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content="fake reply"))])

    def with_structured_output(self, schema: Any, **kwargs: Any) -> Runnable:  # type: ignore[override]
        if not (isinstance(schema, type) and issubclass(schema, BaseModel)):
            raise TypeError("FakeChatModel supports Pydantic schemas only")

        def answer(messages: Any) -> BaseModel:
            msgs = messages if isinstance(messages, list) else [messages]
            self.calls.append((schema.__name__, msgs))
            queue = self.scripts.get(schema.__name__)
            if queue:
                out = build(schema, queue.popleft())
            else:
                responder = self.responders.get(schema.__name__)
                out = build(schema, responder(msgs) if responder else None)
            prompt = "".join(str(getattr(m, "content", m)) for m in msgs)
            record(self.task or schema.__name__, "fake", estimate_tokens(prompt),
                   estimate_tokens(out.model_dump_json()))
            return out

        return RunnableLambda(answer)
