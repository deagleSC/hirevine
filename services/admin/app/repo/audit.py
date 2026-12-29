"""SQL for the admin schema: the append-only audit log and moderation record."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx


async def write(tx: Tx, *, actor_kind: str, actor_id: uuid.UUID | None, actor_email: str | None, action: str,
                target_type: str, target_id: Any, workspace_id: uuid.UUID | None = None, reason: str = "",
                detail: dict[str, Any] | None = None) -> dict[str, Any]:
    row = await tx.fetch_one(
        "insert into audit_log (actor_kind, actor_id, actor_email, action, target_type, target_id, workspace_id, "
        "reason, detail) values (:k, :a, :e, :act, :tt, :tid, :w, :r, cast(:d as jsonb)) returning *",
        {"k": actor_kind, "a": actor_id, "e": actor_email, "act": action, "tt": target_type, "tid": str(target_id),
         "w": workspace_id, "r": reason, "d": json.dumps(detail or {}, default=str)})
    assert row is not None
    return row


async def add_moderation(tx: Tx, *, listing_id: uuid.UUID, workspace_id: uuid.UUID, action: str, reason: str,
                         actor_id: uuid.UUID) -> None:
    await tx.execute("insert into moderation_actions (listing_id, workspace_id, action, reason, actor_id) "
                     "values (:l, :w, :a, :r, :u)",
                     {"l": listing_id, "w": workspace_id, "a": action, "r": reason, "u": actor_id})


async def page(tx: Tx, *, action: str | None, target_id: str | None, workspace_id: uuid.UUID | None,
               before: tuple[datetime, uuid.UUID] | None, limit: int, offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["true"], {"n": limit, "o": offset}
    if action:
        where.append("action = :action")
        params["action"] = action
    if target_id:
        where.append("target_id = :target")
        params["target"] = target_id
    if workspace_id:
        where.append("workspace_id = :w")
        params["w"] = workspace_id
    if before:
        where.append("(at, id) < (:b_at, :b_id)")
        params |= {"b_at": before[0], "b_id": before[1]}
    return await tx.fetch_all(f"select *, count(*) over () as total from audit_log where {' and '.join(where)} "
                              "order by at desc, id desc limit :n offset :o", params)
