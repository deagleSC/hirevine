"""SQL for enquiries from hiring teams, and admins' notes on them."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx


async def create(tx: Tx, *, name: str, email: str, company: str, team_size: str, message: str) -> None:
    await tx.execute("insert into enquiries (name, email, company, team_size, message) values (:n, :e, :c, :t, :m)",
                     {"n": name, "e": email, "c": company, "t": team_size, "m": message})


async def get(tx: Tx, enquiry_id: uuid.UUID, *, lock: bool = False) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select * from enquiries where id = :id{' for update' if lock else ''}",
                              {"id": enquiry_id})


async def page(tx: Tx, *, status: str | None, q: str, before: tuple[datetime, uuid.UUID] | None,
               limit: int, offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["true"], {"n": limit, "o": offset}
    if status:
        where.append("status = :s")
        params["s"] = status
    if q:
        where.append("(name ilike :q or email ilike :q or company ilike :q)")
        params["q"] = f"%{q}%"
    if before:
        where.append("(created_at, id) < (:at, :id)")
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all(f"select *, count(*) over () as total from enquiries where {' and '.join(where)} "
                              "order by created_at desc, id desc limit :n offset :o", params)


async def set_status(tx: Tx, enquiry_id: uuid.UUID, status: str, invite_id: uuid.UUID | None = None) -> None:
    await tx.execute("update enquiries set status = :s, invite_id = coalesce(cast(:i as uuid), invite_id), "
                     "updated_at = now() where id = :id", {"s": status, "i": invite_id, "id": enquiry_id})


async def notes(tx: Tx, enquiry_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select * from enquiry_notes where enquiry_id = :e order by created_at, id",
                              {"e": enquiry_id})


async def add_note(tx: Tx, enquiry_id: uuid.UUID, author_id: uuid.UUID, body: str) -> None:
    await tx.execute("insert into enquiry_notes (enquiry_id, author_id, body) values (:e, :a, :b)",
                     {"e": enquiry_id, "a": author_id, "b": body})


async def count_new(tx: Tx) -> int:
    row = await tx.fetch_one("select count(*) as n from enquiries where status = 'new'")
    return int(row["n"]) if row else 0
