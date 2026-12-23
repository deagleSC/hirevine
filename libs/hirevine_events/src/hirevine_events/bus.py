"""EventBus: what a service uses to publish and consume. It hides the vendor (Inngest) behind
`publish`, `mount` and the consumer list, so moving to SNS + SQS changes only this module."""

from __future__ import annotations

import datetime
import logging
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import Any

import inngest
import inngest.fast_api
from fastapi import FastAPI

from hirevine_core.config import ServiceSettings
from hirevine_core.db import Database, Tx
from hirevine_events import outbox
from hirevine_events.consumers import Consumer, handle
from hirevine_events.dispatcher import Dispatcher, InlineDispatcher, InngestDispatcher, RecordingDispatcher
from hirevine_events.envelope import Envelope
from hirevine_events.jobs import jobs_router, record_failure

log = logging.getLogger("hirevine.events")

SERVE_PATH = "/api/inngest"
CONSUMER_CONCURRENCY = 5
# Every run of every schedule counts towards Inngest's monthly executions (50,000 on the free plan), and this one
# runs in each service. Events normally go out right after the commit; the sweep only picks up a failed send.
SWEEP_SCHEDULE = "0 * * * *"


@dataclass(frozen=True)
class Cron:
    """A scheduled job a service runs (Inngest cron syntax, UTC). `fn` returns a small summary."""

    name: str
    schedule: str
    fn: Callable[[], Awaitable[dict[str, Any]]]


def make_inngest_client(settings: ServiceSettings) -> inngest.Inngest:
    base = settings.inngest_base_url or None
    return inngest.Inngest(
        app_id=f"hirevine-{settings.service_name}",
        is_production=not settings.inngest_dev,
        api_base_url=base,
        event_api_base_url=base,
        event_key=settings.inngest_event_key or ("local" if settings.inngest_dev else None),
        signing_key=settings.inngest_signing_key or None,
        logger=logging.getLogger("hirevine.inngest"),
    )


class EventBus:
    def __init__(self, settings: ServiceSettings, db: Database, consumers: Sequence[Consumer] = (),
                 dispatcher: Dispatcher | None = None, crons: Sequence[Cron] = ()) -> None:
        self.settings = settings
        self.db = db
        self.consumers = list(consumers)
        self.crons = list(crons)
        self.client = make_inngest_client(settings)
        if dispatcher is not None:
            self.dispatcher: Dispatcher = dispatcher
        elif settings.event_dispatcher == "inline":
            if not settings.is_dev:
                raise RuntimeError("EVENT_DISPATCHER=inline is for local development and tests only")
            self.dispatcher = InlineDispatcher(self.deliver_local)
        elif settings.event_dispatcher == "recording":
            self.dispatcher = RecordingDispatcher()
        else:
            self.dispatcher = InngestDispatcher(self.client)

    # ---- publishing -----------------------------------------------------------------------------

    async def publish(self, tx: Tx, envelope: Envelope) -> None:
        """Write to the outbox in the caller's transaction; relay to the bus after it commits."""
        if envelope.source != self.settings.service_name:
            raise ValueError(f"{self.settings.service_name} can't publish as {envelope.source}")
        await outbox.write(tx, envelope)

        async def send() -> None:
            await outbox.relay(self.db, self.dispatcher, [envelope])

        tx.after_commit(send)

    def event(self, type: str, *, subject: Any, data: dict[str, Any], workspace_id: Any) -> Envelope:
        return Envelope.new(type=type, source=self.settings.service_name, subject=subject, data=data,
                            workspace_id=workspace_id)

    async def sweep(self, older_than_seconds: int = outbox.SWEEP_AFTER_SECONDS) -> int:
        return await outbox.sweep(self.db, self.dispatcher, older_than_seconds)

    # ---- consuming ------------------------------------------------------------------------------

    async def deliver_local(self, envelope: Envelope) -> None:
        for c in self.consumers:
            if c.event_type == envelope.type:
                try:
                    await handle(self.db, c, envelope)
                except Exception as exc:
                    log.exception("inline consumer %s failed for %s", c.name, envelope.id)
                    await record_failure(self.db, c, envelope, exc, attempts=1)

    def functions(self) -> list[inngest.Function[Any]]:
        fns: list[inngest.Function[Any]] = []
        service = self.settings.service_name
        for c in self.consumers:
            fns.append(self._consumer_fn(service, c))

        @self.client.create_function(
            fn_id="outbox-sweep", name=f"{service}: outbox sweep",
            trigger=inngest.TriggerCron(cron=SWEEP_SCHEDULE), retries=0,
            singleton=inngest.Singleton(mode="skip"),
        )
        async def sweep_fn(ctx: inngest.Context) -> dict[str, int]:
            return {"sent": await self.sweep()}

        fns.append(sweep_fn)
        fns.extend(self._cron_fn(service, cron) for cron in self.crons)
        return fns

    def _cron_fn(self, service: str, cron: Cron) -> inngest.Function[Any]:
        @self.client.create_function(
            fn_id=cron.name, name=f"{service}: {cron.name}", trigger=inngest.TriggerCron(cron=cron.schedule),
            retries=1, singleton=inngest.Singleton(mode="skip"),
        )
        async def fn(ctx: inngest.Context) -> dict[str, Any]:
            return await cron.fn()

        return fn

    def _consumer_fn(self, service: str, c: Consumer) -> inngest.Function[Any]:
        @self.client.create_function(
            fn_id=c.name, name=f"{service}: {c.name} ({c.event_type})",
            trigger=inngest.TriggerEvent(event=c.event_type), retries=c.retries,
            concurrency=[inngest.Concurrency(limit=CONSUMER_CONCURRENCY, key="event.data.workspace_id")],
            timeouts=inngest.Timeouts(finish=datetime.timedelta(seconds=280)),
        )
        async def fn(ctx: inngest.Context) -> dict[str, Any]:
            envelope = Envelope.model_validate(dict(ctx.event.data))
            try:
                handled = await handle(self.db, c, envelope)
            except Exception as exc:
                if ctx.attempt >= c.retries:  # the last attempt: keep it for the admin Jobs page
                    await record_failure(self.db, c, envelope, exc, attempts=ctx.attempt + 1)
                raise
            return {"event_id": str(envelope.id), "handled": handled}

        return fn

    def mount(self, app: FastAPI) -> None:
        app.include_router(jobs_router(self))
        inngest.fast_api.serve(app, self.client, self.functions(), serve_path=SERVE_PATH,
                               serve_origin=self.settings.inngest_serve_origin or None)
