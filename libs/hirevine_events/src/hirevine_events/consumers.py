"""Idempotent consumers: the inbox row and the consumer's own change commit together, so a repeated
delivery of the same event does nothing."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from opentelemetry import propagate

from hirevine_core.db import Database, Tx
from hirevine_core.logging import workspace_var
from hirevine_core.telemetry import tracer
from hirevine_events.catalog import CATALOG
from hirevine_events.envelope import Envelope

log = logging.getLogger("hirevine.events")

Handler = Callable[[Tx, Envelope], Awaitable[None]]


@dataclass(frozen=True)
class Consumer:
    name: str
    event_type: str
    handler: Handler
    retries: int = 4

    def __post_init__(self) -> None:
        if self.event_type not in CATALOG:
            raise ValueError(f"Unknown event type {self.event_type!r}")


def consumer(event_type: str, name: str | None = None, retries: int = 4) -> Callable[[Handler], Consumer]:
    def wrap(fn: Handler) -> Consumer:
        return Consumer(name or fn.__name__.replace("_", "-"), event_type, fn, retries)

    return wrap


async def handle(db: Database, c: Consumer, envelope: Envelope) -> bool:
    """Run `c` for `envelope` once. Returns False when this consumer already handled the event."""
    token = workspace_var.set(str(envelope.workspace_id) if envelope.workspace_id else None)
    try:
        parent = propagate.extract({"traceparent": envelope.traceparent} if envelope.traceparent else {})
        with tracer("hirevine.events").start_as_current_span(
            f"consume {envelope.type}", context=parent,
            attributes={"messaging.message.id": str(envelope.id), "hirevine.consumer": c.name,
                        "hirevine.correlation_id": envelope.correlation_id},
        ):
            async with db.transaction() as tx:
                claimed = await tx.fetch_one(
                    "insert into inbox (event_id, consumer, event_type) values (:id, :c, :t) "
                    "on conflict do nothing returning event_id",
                    {"id": envelope.id, "c": c.name, "t": envelope.type},
                )
                if not claimed:
                    log.info("duplicate %s %s ignored by %s", envelope.type, envelope.id, c.name)
                    return False
                await c.handler(tx, envelope)
            return True
    finally:
        workspace_var.reset(token)
