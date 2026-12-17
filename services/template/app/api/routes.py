"""Public routes under /v1/template (reached through the gateway) and internal routes under /internal
(service token only, never exposed by the gateway)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Request, status

from hirevine_core.auth import CurrentPrincipal, Principal, require_role, require_service
from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_core.telemetry import current_trace_id
from hirevine_events import EventBus
from hirevine_events.outbox import backlog

from app.api.schemas import Backlog, Ping, WhoAmI
from app.repo import pings

public = APIRouter(prefix="/v1/template", tags=["template"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _ping(row: dict[str, Any]) -> Ping:
    return Ping(id=row["id"], workspace_id=row["workspace_id"], created_at=row["created_at"],
                delivered=row.get("event_id") is not None, deliveries=row.get("deliveries") or 0,
                event_id=row.get("event_id"))


@public.get("/whoami", response_model=WhoAmI, operation_id="template_whoami")
async def whoami(principal: CurrentPrincipal) -> WhoAmI:
    return WhoAmI(user_id=principal.user_id, role=principal.role, workspace_id=principal.workspace_id,
                  service="template", trace_id=current_trace_id())


@public.post("/pings", response_model=Ping, status_code=status.HTTP_201_CREATED, operation_id="template_create_ping")
async def create_ping(request: Request, principal: Principal = require_role("manager", "admin")) -> Ping:
    """Start a test event: the ping row and its `platform.pinged` event commit together."""
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    bus = _bus(request)
    async with _db(request).transaction(principal.claims()) as tx:
        row = await pings.create(tx, principal.workspace_id, principal.user_id)
        await bus.publish(tx, bus.event("platform.pinged", subject=row["id"], data={"ping_id": row["id"]},
                                        workspace_id=principal.workspace_id))
    return _ping(row)


@public.get("/pings/{ping_id}", response_model=Ping, operation_id="template_get_ping")
async def get_ping(ping_id: uuid.UUID, request: Request, principal: CurrentPrincipal) -> Ping:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await pings.get(tx, ping_id)
    if row is None:
        raise Problem(404, "not_found", "No such ping")
    return _ping(row)


@internal.get("/outbox/backlog", response_model=Backlog)
async def outbox_backlog(request: Request, caller: str = require_service("admin", "template")) -> Backlog:
    return Backlog(unsent=await backlog(_db(request)))
