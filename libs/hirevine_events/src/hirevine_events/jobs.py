"""Failed background work, for the admin Jobs page.

A consumer run that fails after its last retry is written to `consumer_failures` with the envelope and
the error. Every service serves the same two internal routes (admin only): the open failures with the
outbox backlog, and a retry that runs the consumer again in-process. The inbox keeps a retry idempotent,
so retrying an event that did go through in the meantime changes nothing.
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from fastapi import APIRouter, Request
from pydantic import BaseModel

from hirevine_core.auth import require_service
from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, CursorPage, PageLimit, cut, decode
from hirevine_events.consumers import Consumer, handle
from hirevine_events.envelope import Envelope

if TYPE_CHECKING:
    from hirevine_events.bus import EventBus

log = logging.getLogger("hirevine.events")


async def record_failure(db: Database, c: Consumer, envelope: Envelope, error: BaseException, attempts: int) -> None:
    try:
        async with db.transaction() as tx:
            await tx.execute(
                "insert into consumer_failures (event_id, consumer, event_type, envelope, error, attempts) "
                "values (:e, :c, :t, cast(:env as jsonb), :err, :a) "
                "on conflict (event_id, consumer) do update set error = excluded.error, "
                "attempts = consumer_failures.attempts + excluded.attempts, failed_at = now(), resolved_at = null",
                {"e": envelope.id, "c": c.name, "t": envelope.type, "env": json.dumps(envelope.to_json()),
                 "err": f"{type(error).__name__}: {error}"[:1000], "a": attempts})
    except Exception:
        log.exception("could not record the failure of %s for %s", c.name, envelope.id)


class Failure(BaseModel):
    id: uuid.UUID
    event_id: uuid.UUID
    consumer: str
    event_type: str
    workspace_id: uuid.UUID | None
    error: str
    attempts: int
    failed_at: datetime
    retried_at: datetime | None


class JobsView(BaseModel):
    service: str
    failed: int
    # The newest 200, for an admin service that is older than `/internal/jobs/failures`.
    failures: list[Failure]
    outbox_unsent: int
    outbox_oldest: datetime | None
    outbox_last_error: str | None


class FailurePage(CursorPage[Failure]):
    pass


class RetryResult(BaseModel):
    id: uuid.UUID
    status: str  # resolved | already_handled | failed
    error: str | None = None


def _failure(row: dict[str, Any]) -> Failure:
    ws = (row["envelope"] or {}).get("workspace_id")
    return Failure(id=row["id"], event_id=row["event_id"], consumer=row["consumer"], event_type=row["event_type"],
                   workspace_id=uuid.UUID(ws) if ws else None, error=row["error"], attempts=row["attempts"],
                   failed_at=row["failed_at"], retried_at=row["retried_at"])


async def view(db: Database, service: str) -> JobsView:
    async with db.transaction() as tx:
        rows = await tx.fetch_all("select * from consumer_failures where resolved_at is null "
                                  "order by failed_at desc limit 200")
        box = await tx.fetch_one(
            "select count(*) as n, min(created_at) as oldest, "
            "(select count(*) from consumer_failures where resolved_at is null) as failed, "
            "(select last_error from outbox where sent_at is null and last_error is not null "
            " order by created_at desc limit 1) as last_error "
            "from outbox where sent_at is null")
    assert box is not None
    return JobsView(service=service, failed=int(box["failed"]), failures=[_failure(r) for r in rows],
                    outbox_unsent=int(box["n"]), outbox_oldest=box["oldest"], outbox_last_error=box["last_error"])


async def failures(db: Database, *, cursor: str | None, limit: int) -> FailurePage:
    """The service's open failures, newest first."""
    before = decode(cursor)
    where, params = "resolved_at is null", {"n": limit + 1}
    if before:
        where += " and (failed_at, id) < (:at, :id)"
        params |= {"at": before[0], "id": before[1]}
    async with db.transaction() as tx:
        rows = await tx.fetch_all(f"select * from consumer_failures where {where} "
                                  "order by failed_at desc, id desc limit :n", params)
    rows, next_cursor = cut(rows, limit, "failed_at")
    return FailurePage(items=[_failure(r) for r in rows], next_cursor=next_cursor)


async def retry(bus: EventBus, failure_id: uuid.UUID) -> RetryResult:
    async with bus.db.transaction() as tx:
        row = await tx.fetch_one("select * from consumer_failures where id = :id", {"id": failure_id})
    if row is None:
        raise Problem(404, "not_found", "No such failed job")
    c = next((c for c in bus.consumers if c.name == row["consumer"]), None)
    if c is None:
        raise Problem(409, "consumer_gone", "This consumer no longer exists")
    envelope = Envelope.model_validate(row["envelope"])
    try:
        handled = await handle(bus.db, c, envelope)
    except Exception as exc:
        async with bus.db.transaction() as tx:
            await tx.execute("update consumer_failures set retried_at = now(), attempts = attempts + 1, "
                             "error = :err where id = :id",
                             {"id": failure_id, "err": f"{type(exc).__name__}: {exc}"[:1000]})
        return RetryResult(id=failure_id, status="failed", error=str(exc)[:300])
    async with bus.db.transaction() as tx:
        await tx.execute("update consumer_failures set retried_at = now(), resolved_at = now() where id = :id",
                         {"id": failure_id})
    return RetryResult(id=failure_id, status="resolved" if handled else "already_handled")


def jobs_router(bus: EventBus) -> APIRouter:
    router = APIRouter(prefix="/internal/jobs", tags=["internal"], include_in_schema=False)

    @router.get("", response_model=JobsView)
    async def jobs(request: Request, caller: str = require_service("admin")) -> JobsView:
        return await view(bus.db, bus.settings.service_name)

    @router.get("/failures", response_model=FailurePage)
    async def open_failures(cursor: str | None = None, limit: PageLimit = DEFAULT_LIMIT,
                            caller: str = require_service("admin")) -> FailurePage:
        return await failures(bus.db, cursor=cursor, limit=limit)

    @router.post("/{failure_id}/retry", response_model=RetryResult)
    async def retry_one(failure_id: uuid.UUID, caller: str = require_service("admin")) -> RetryResult:
        return await retry(bus, failure_id)

    @router.post("/outbox/sweep")
    async def sweep(caller: str = require_service("admin")) -> dict[str, int]:
        return {"sent": await bus.sweep(older_than_seconds=0)}

    return router
