"""SQL for the notification schema only."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx

_COLS = "id, audience, user_id, workspace_id, kind, title, body, link, read_at, created_at"


async def add(tx: Tx, *, audience: str, user_id: uuid.UUID | None, workspace_id: uuid.UUID | None, kind: str,
              title: str, body: str, link: str, source_event_id: uuid.UUID) -> None:
    await tx.execute(
        "insert into notifications (audience, user_id, workspace_id, kind, title, body, link, source_event_id) "
        "values (:a, :u, :w, :k, :t, :b, :l, :e) on conflict (source_event_id, audience) do nothing",
        {"a": audience, "u": user_id, "w": workspace_id, "k": kind, "t": title, "b": body, "l": link,
         "e": source_event_id})


async def page(tx: Tx, limit: int, before: datetime | None) -> list[dict[str, Any]]:
    """RLS limits rows to the caller's own and (for managers) their workspace's."""
    where = "where created_at < :before " if before else ""
    return await tx.fetch_all(f"select {_COLS} from notifications {where}order by created_at desc limit :limit",
                              {"limit": limit, "before": before})


async def since(tx: Tx, after: datetime) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_COLS} from notifications where created_at > :after order by created_at",
                              {"after": after})


async def unread(tx: Tx) -> int:
    row = await tx.fetch_one("select count(*) as n from notifications where read_at is null")
    return int(row["n"]) if row else 0


async def mark_read(tx: Tx, ids: list[uuid.UUID] | None) -> None:
    if ids is None:
        await tx.execute("update notifications set read_at = now() where read_at is null")
    else:
        await tx.execute("update notifications set read_at = now() where read_at is null and id = any(:ids)",
                         {"ids": ids})


async def delete_for_user(tx: Tx, user_id: uuid.UUID) -> None:
    await tx.execute("delete from notifications where audience = 'user' and user_id = :u", {"u": user_id})
