"""A cache of typed model answers in the service's own `llm_cache` table (ported from v1).

The key covers the task, the provider, the task's models, the output schema and the exact prompt, so
any change to one of them misses. Used where the same input can come back (a resume re-analysed after
a budget delay, a retried consumer, an eval re-run); a hit makes no model call and costs nothing.
Off with the fake provider and with LLM_CACHE=false.
"""

from __future__ import annotations

import hashlib
import json
import logging
from collections.abc import Awaitable, Callable, Iterator, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel

from hirevine_ai.models import AISettings, ai_settings, models_for
from hirevine_core.db import Database

if TYPE_CHECKING:
    from langchain_core.messages import BaseMessage

log = logging.getLogger("hirevine.ai.cache")

_store: ContextVar[Database | None] = ContextVar("hirevine_ai_cache_db", default=None)


@contextmanager
def cache_in(db: Database) -> Iterator[None]:
    """Graph nodes inside this block cache in `db` without being handed it."""
    token = _store.set(db)
    try:
        yield
    finally:
        _store.reset(token)


def _prompt(messages: Sequence[BaseMessage] | Any) -> Any:
    if isinstance(messages, Sequence) and not isinstance(messages, str):
        return [[getattr(m, "type", type(m).__name__), getattr(m, "content", str(m))] for m in messages]
    return str(messages)


def cache_key(task: str, schema: type[BaseModel], messages: Any, s: AISettings) -> str:
    material = json.dumps([task, s.model_provider, list(models_for(task, s)), schema.model_json_schema(),
                           _prompt(messages)], sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(material.encode()).hexdigest()


async def cached[T: BaseModel](db: Database | None, task: str, schema: type[T], messages: Any,
                               call: Callable[[], Awaitable[T]], settings: AISettings | None = None) -> T:
    s = settings or ai_settings()
    db = db or _store.get()
    if db is None or not s.llm_cache or s.model_provider == "fake":
        return await call()
    key = cache_key(task, schema, messages, s)
    try:
        async with db.transaction() as tx:
            row = await tx.fetch_one("select response from llm_cache where key_hash = :k", {"k": key})
        if row:
            return schema.model_validate(row["response"])
    except Exception:
        log.warning("llm cache read failed for %s", task)
    out = await call()
    try:
        async with db.transaction() as tx:
            await tx.execute("insert into llm_cache (key_hash, task, response) values (:k, :t, cast(:r as jsonb)) "
                             "on conflict (key_hash) do nothing", {"k": key, "t": task, "r": out.model_dump_json()})
    except Exception:
        log.warning("llm cache write failed for %s", task)
    return out
