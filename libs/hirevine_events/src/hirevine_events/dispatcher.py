"""Dispatchers move envelopes from the outbox to the event bus. Inngest now; SQS later.

No vendor SDK is imported outside this module and `bus.py`.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Sequence
from typing import Protocol

import inngest

from hirevine_events.envelope import Envelope

log = logging.getLogger("hirevine.events")


class Dispatcher(Protocol):
    async def send(self, events: Sequence[Envelope]) -> None: ...


def to_inngest(e: Envelope) -> inngest.Event:
    # The envelope ID is the Inngest event ID, so Inngest also drops a re-sent duplicate within 24 hours.
    return inngest.Event(name=e.type, id=str(e.id), data=e.to_json(), ts=int(e.time.timestamp() * 1000))


class InngestDispatcher:
    def __init__(self, client: inngest.Inngest) -> None:
        self.client = client

    async def send(self, events: Sequence[Envelope]) -> None:
        if events:
            await self.client.send([to_inngest(e) for e in events])


class RecordingDispatcher:
    """Tests: keeps what was sent."""

    def __init__(self) -> None:
        self.sent: list[Envelope] = []
        self.fail_next = 0

    async def send(self, events: Sequence[Envelope]) -> None:
        if self.fail_next:
            self.fail_next -= 1
            raise ConnectionError("simulated bus outage")
        self.sent.extend(events)


class InlineDispatcher:
    """Dev and tests (EVENT_DISPATCHER=inline): delivers to this service's own consumers in-process,
    right after commit, with no Inngest server. No retries."""

    def __init__(self, deliver: Callable[[Envelope], Awaitable[None]]) -> None:
        self.deliver = deliver
        self.tasks: set[asyncio.Task[None]] = set()

    async def send(self, events: Sequence[Envelope]) -> None:
        for e in events:
            task = asyncio.create_task(self.deliver(e))
            self.tasks.add(task)
            task.add_done_callback(self.tasks.discard)

    async def drain(self) -> None:
        while self.tasks:
            await asyncio.gather(*list(self.tasks), return_exceptions=True)
