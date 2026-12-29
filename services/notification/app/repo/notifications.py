"""SQL for the notification schema only."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx

_COLS = "id, audience, user_id, workspace_id, kind, title, body, link, read_at, created_at, updated_at, count"


async def add(tx: Tx, *, audience: str, user_id: uuid.UUID | None, workspace_id: uuid.UUID | None, kind: str,
              title: str, body: str, link: str, source_event_id: uuid.UUID) -> None:
    await tx.execute(
        "insert into notifications (audience, user_id, workspace_id, kind, title, body, link, source_event_id) "
        "values (:a, :u, :w, :k, :t, :b, :l, :e) on conflict (source_event_id, audience, user_id) do nothing",
        {"a": audience, "u": user_id, "w": workspace_id, "k": kind, "t": title, "b": body, "l": link,
         "e": source_event_id})


async def add_grouped(tx: Tx, *, audience: str, workspace_id: uuid.UUID | None, kind: str, group_key: str,
                      source_event_id: uuid.UUID, single: tuple[str, str, str],
                      rolled: tuple[str, str, str]) -> None:
    """A routine notification for a workspace, or for our admins. If they have an unread one in the same group,
    count this event into it (with the rolled-up title, body and link for the new count) and move it to the top;
    otherwise start a new one with the single-event wording. The advisory lock keeps two events of one
    group from racing to start two rows."""
    await tx.execute("select pg_advisory_xact_lock(hashtextextended(:k, 0))", {"k": f"{workspace_id}:{group_key}"})
    row = await tx.fetch_one(
        "select id, count from notifications where workspace_id is not distinct from :w and group_key = :g "
        "and read_at is null",
        {"w": workspace_id, "g": group_key})
    if row is None:
        title, body, link = single
        await tx.execute(
            "insert into notifications (audience, workspace_id, kind, title, body, link, source_event_id, group_key) "
            "values (:a, :w, :k, :t, :b, :l, :e, :g) "
            "on conflict (source_event_id, audience, user_id) do nothing",
            {"a": audience, "w": workspace_id, "k": kind, "t": title, "b": body, "l": link,
             "e": source_event_id, "g": group_key})
        return
    n = int(row["count"]) + 1
    title, body, link = (part.replace("{n}", str(n)) for part in rolled)
    await tx.execute(
        "update notifications set count = :n, title = :t, body = :b, link = :l, updated_at = now() where id = :id",
        {"n": n, "t": title, "b": body, "l": link, "id": row["id"]})


async def page(tx: Tx, limit: int, before: tuple[datetime, uuid.UUID] | None,
               offset: int = 0, *, unread_only: bool = False) -> list[dict[str, Any]]:
    """RLS limits rows to the caller's own and (for managers) their workspace's. Newest activity first."""
    conditions = ["read_at is null"] if unread_only else []
    params: dict[str, Any] = {"limit": limit, "o": offset}
    if before:
        conditions.append("(updated_at, id) < (:before_at, :before_id)")
        params |= {"before_at": before[0], "before_id": before[1]}
    where = f"where {' and '.join(conditions)} " if conditions else ""
    return await tx.fetch_all(
        f"select {_COLS}, count(*) over () as total from notifications {where}"
        "order by updated_at desc, id desc limit :limit offset :o", params)


async def since(tx: Tx, after: datetime) -> list[dict[str, Any]]:
    """New notifications, and rolled-up ones that counted another event."""
    return await tx.fetch_all(f"select {_COLS} from notifications where updated_at > :after order by updated_at",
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
