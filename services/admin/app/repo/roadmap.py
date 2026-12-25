"""SQL for the roadmap board. Every change to a column renumbers it from 0, so positions never collide."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx


async def cards(tx: Tx, *, lock: bool = False) -> list[dict[str, Any]]:
    """Every card, in board order. `lock` holds the board still while a card moves."""
    if lock:
        await tx.execute("select pg_advisory_xact_lock(hashtext('admin.roadmap_cards'))")
    return await tx.fetch_all("select * from roadmap_cards order by status, position, created_at, id")


async def get(tx: Tx, card_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one("select * from roadmap_cards where id = :id for update", {"id": card_id})


async def create(tx: Tx, *, title: str, track: str, status: str, notes: str, link: str | None) -> uuid.UUID:
    row = await tx.fetch_one("insert into roadmap_cards (title, track, status, notes, link, position) values "
                             "(:t, :r, :s, :n, :l, 1000000) returning id",
                             {"t": title, "r": track, "s": status, "n": notes, "l": link})
    assert row is not None
    return row["id"]


async def edit(tx: Tx, card_id: uuid.UUID, *, title: str, track: str, notes: str, link: str | None) -> None:
    await tx.execute("update roadmap_cards set title = :t, track = :r, notes = :n, link = :l, updated_at = now() "
                     "where id = :id", {"id": card_id, "t": title, "r": track, "n": notes, "l": link})


async def arrange(tx: Tx, status: str, ids: list[uuid.UUID]) -> None:
    """Make `ids` the whole of a column, top to bottom."""
    await tx.execute("update roadmap_cards c set status = :s, position = o.n - 1 "
                     "from unnest(cast(:ids as uuid[])) with ordinality o(id, n) where c.id = o.id",
                     {"s": status, "ids": ids})


async def touch(tx: Tx, card_id: uuid.UUID) -> None:
    await tx.execute("update roadmap_cards set updated_at = now() where id = :id", {"id": card_id})


async def delete(tx: Tx, card_id: uuid.UUID) -> None:
    await tx.execute("delete from roadmap_cards where id = :id", {"id": card_id})
