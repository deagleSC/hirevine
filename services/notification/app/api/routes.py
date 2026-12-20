"""Public routes under /v1/notification (through the gateway)."""

from __future__ import annotations

import asyncio
import json
import time
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse

from hirevine_core.auth import CurrentPrincipal
from hirevine_core.db import Database
from hirevine_core.errors import Problem

from app.api import schemas
from app.config import Settings
from app.repo import notifications as repo

public = APIRouter(prefix="/v1/notification", tags=["notification"])
# A notification row can commit a little after its created_at (the transaction's start), so the stream looks
# back this far each time and skips the ones it already sent.
LOOKBACK = timedelta(seconds=30)


def _db(request: Request) -> Database:
    return request.app.state.db


def _view(row: dict[str, Any]) -> schemas.Notification:
    return schemas.Notification(id=row["id"], kind=row["kind"], title=row["title"], body=row["body"],
                                link=row["link"], read=row["read_at"] is not None, created_at=row["created_at"],
                                updated_at=row["updated_at"], count=row["count"])


@public.get("/notifications", response_model=schemas.NotificationPage, operation_id="notification_list")
async def list_notifications(request: Request, principal: CurrentPrincipal, limit: int = Query(20, ge=1, le=50),
                             cursor: str | None = None) -> schemas.NotificationPage:
    try:
        before = datetime.fromtimestamp(int(cursor) / 1_000_000, UTC) if cursor else None
    except ValueError:
        raise Problem(400, "bad_cursor", "This page link is not valid") from None
    async with _db(request).transaction(principal.claims()) as tx:
        rows = await repo.page(tx, limit + 1, before)
        unread = await repo.unread(tx)
    more = len(rows) > limit
    rows = rows[:limit]
    last = rows[-1]["updated_at"] if rows and more else None
    return schemas.NotificationPage(items=[_view(r) for r in rows], unread=unread,
                                    next_cursor=str(round(last.timestamp() * 1_000_000)) if last else None)


@public.post("/notifications/read", response_model=schemas.Unread, operation_id="notification_mark_read")
async def mark_read(body: schemas.MarkRead, request: Request, principal: CurrentPrincipal) -> schemas.Unread:
    async with _db(request).transaction(principal.claims()) as tx:
        await repo.mark_read(tx, body.ids)
        return schemas.Unread(unread=await repo.unread(tx))


def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@public.get("/stream", operation_id="notification_stream", response_class=StreamingResponse,
            responses={200: {"content": {"text/event-stream": {}}}})
async def stream(request: Request, principal: CurrentPrincipal) -> StreamingResponse:
    """Server-sent events: `unread` (the count) on connect and on change, and `notification` for each new
    one. A connection lasts about four minutes; the client reconnects (and polls if streaming fails)."""
    db, settings = _db(request), request.app.state.settings
    assert isinstance(settings, Settings)
    claims = principal.claims()

    async def events() -> AsyncIterator[str]:
        started = time.monotonic()
        last_beat = started
        async with db.transaction(claims) as tx:
            unread = await repo.unread(tx)
            cursor = datetime.now(UTC)
        # A rolled-up notification is sent again each time it counts another event.
        seen: set[tuple[str, datetime]] = set()
        yield "retry: 3000\n\n" + _sse("unread", {"unread": unread})
        while time.monotonic() - started < settings.stream_max_seconds:
            if await request.is_disconnected():
                return
            await asyncio.sleep(settings.stream_poll_seconds)
            async with db.transaction(claims) as tx:
                rows = [r for r in await repo.since(tx, cursor - LOOKBACK)
                        if (str(r["id"]), r["updated_at"]) not in seen]
                count = await repo.unread(tx)
            for r in rows:
                seen.add((str(r["id"]), r["updated_at"]))
                cursor = max(cursor, r["updated_at"])
                yield _sse("notification", _view(r).model_dump(mode="json"))
            if count != unread or rows:
                unread = count
                yield _sse("unread", {"unread": unread})
            if time.monotonic() - last_beat > settings.stream_heartbeat_seconds:
                last_beat = time.monotonic()
                yield ": keep-alive\n\n"

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"cache-control": "no-store", "x-accel-buffering": "no"})
