"""SQL for support requests and their messages. Row-level security limits a manager or candidate to their own
requests and hides admins' notes from them."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx

# The first message says what a request is about: requests have no subject.
_PREVIEW = ("(select left(m.body, 200) from support_messages m where m.request_id = r.id and m.kind = 'message' "
            "order by m.created_at limit 1) as preview")


async def create(tx: Tx, *, source: str, topic: str, message: str, name: str, email: str,
                 user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None) -> dict[str, Any]:
    row = await tx.fetch_one(
        "insert into support_requests (source, topic, user_id, workspace_id, name, email) "
        "values (:s, :t, :u, :w, :n, :e) returning *",
        {"s": source, "t": topic, "u": user_id, "w": workspace_id, "n": name, "e": email})
    assert row is not None
    await add_message(tx, row["id"], author_kind="requester", author_id=user_id, body=message)
    return row


async def add_message(tx: Tx, request_id: uuid.UUID, *, author_kind: str, author_id: uuid.UUID | None, body: str,
                      kind: str = "message") -> None:
    await tx.execute("insert into support_messages (request_id, author_kind, author_id, kind, body) "
                     "values (:r, :ak, :a, :k, :b)",
                     {"r": request_id, "ak": author_kind, "a": author_id, "k": kind, "b": body})


async def get(tx: Tx, request_id: uuid.UUID, *, lock: bool = False) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select r.*, {_PREVIEW} from support_requests r where r.id = :id"
                              f"{' for update of r' if lock else ''}", {"id": request_id})


async def messages(tx: Tx, request_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select * from support_messages where request_id = :r order by created_at, id",
                              {"r": request_id})


async def set_status(tx: Tx, request_id: uuid.UUID, status: str) -> None:
    """Move a request on. The wait starts when it opens again, not with each message while it is open."""
    await tx.execute(
        "update support_requests set status = cast(:s as text), updated_at = clock_timestamp(), waiting_since = "
        "case when cast(:s as text) = 'open' and status <> 'open' then clock_timestamp() else waiting_since end "
        "where id = :id", {"s": status, "id": request_id})


async def mine(tx: Tx, user_id: uuid.UUID, before: tuple[datetime, uuid.UUID] | None,
               limit: int, offset: int = 0) -> list[dict[str, Any]]:
    where, params = "r.user_id = :u", {"u": user_id, "n": limit, "o": offset}
    if before:
        where += " and (r.updated_at, r.id) < (:at, :id)"
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all(f"select r.*, {_PREVIEW}, count(*) over () as total "
                              f"from support_requests r where {where} "
                              "order by r.updated_at desc, r.id desc limit :n offset :o", params)


async def page(tx: Tx, *, status: str | None, source: str | None, topic: str | None, q: str,
               after: tuple[datetime, uuid.UUID] | None, limit: int,
               offset: int = 0) -> list[dict[str, Any]]:
    """Open requests come longest wait first; any other view, latest activity first."""
    column, way, beyond = ("waiting_since", "asc", ">") if status == "open" else ("updated_at", "desc", "<")
    where, params = ["true"], {"n": limit, "o": offset}
    for name, value in (("status", status), ("source", source), ("topic", topic)):
        if value:
            where.append(f"r.{name} = :{name}")
            params[name] = value
    if q:
        where.append("(r.name ilike :q or r.email ilike :q or 'HV-' || r.number ilike :q)")
        params["q"] = f"%{q}%"
    if after:
        where.append(f"(r.{column}, r.id) {beyond} (:at, :id)")
        params |= {"at": after[0], "id": after[1]}
    return await tx.fetch_all(
        f"select r.*, r.{column} as sort_at, {_PREVIEW}, count(*) over () as total "
        f"from support_requests r where {' and '.join(where)} "
        f"order by r.{column} {way}, r.id {way} limit :n offset :o", params)


async def count_open(tx: Tx) -> int:
    row = await tx.fetch_one("select count(*) as n from support_requests where status = 'open'")
    return int(row["n"]) if row else 0


async def erase_user(tx: Tx, user_id: uuid.UUID) -> None:
    await tx.execute("delete from support_requests where user_id = :u", {"u": user_id})
