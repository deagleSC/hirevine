"""SQL for the template's own schema only."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx


async def create(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> dict[str, Any]:
    row = await tx.fetch_one(
        "insert into pings (workspace_id, created_by) values (:w, :u) returning id, workspace_id, created_at",
        {"w": workspace_id, "u": user_id})
    assert row is not None
    return row


async def get(tx: Tx, ping_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(
        "select p.id, p.workspace_id, p.created_at, r.event_id, r.deliveries, r.received_at "
        "from pings p left join ping_receipts r on r.ping_id = p.id where p.id = :id", {"id": ping_id})


async def record_receipt(tx: Tx, ping_id: uuid.UUID, workspace_id: uuid.UUID, event_id: uuid.UUID) -> None:
    await tx.execute(
        "insert into ping_receipts (ping_id, workspace_id, event_id) values (:p, :w, :e) "
        "on conflict (ping_id) do update set deliveries = ping_receipts.deliveries + 1",
        {"p": ping_id, "w": workspace_id, "e": event_id})
