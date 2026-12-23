"""SQL for the builder schema only."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx

_THREAD = "id, workspace_id, created_by, listing_id, listing_status, busy_until, created_at, updated_at"
_PROPOSAL = ("id, thread_id, workspace_id, listing_id, base_version, operations, changes, diff, status, "
             "applied_version, error, created_by, decided_by, created_at, decided_at")


async def create(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID, listing_id: uuid.UUID | None) -> dict[str, Any]:
    if listing_id is not None:
        row = await tx.fetch_one(
            f"insert into threads (workspace_id, created_by, listing_id) values (:w, :u, :l) "
            f"on conflict (listing_id) do update set updated_at = threads.updated_at returning {_THREAD}",
            {"w": workspace_id, "u": user_id, "l": listing_id})
    else:
        row = await tx.fetch_one(
            f"insert into threads (workspace_id, created_by) values (:w, :u) returning {_THREAD}",
            {"w": workspace_id, "u": user_id})
    assert row is not None
    return row


async def get(tx: Tx, thread_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_THREAD} from threads where id = :id", {"id": thread_id})


async def claim_turn(tx: Tx, thread_id: uuid.UUID, seconds: int) -> datetime | None:
    """Hold the thread for one turn. The time it is held until names the turn: see `owns_turn`."""
    row = await tx.fetch_one(
        "update threads set busy_until = now() + make_interval(secs => :s), updated_at = now() "
        "where id = :id and (busy_until is null or busy_until < now()) returning busy_until",
        {"id": thread_id, "s": seconds})
    return row["busy_until"] if row else None


async def owns_turn(tx: Tx, thread_id: uuid.UUID, turn: datetime, *, for_update: bool = False) -> bool:
    """False once the manager stopped this turn (or a later one started): it must not write anything more."""
    row = await tx.fetch_one(f"select busy_until from threads where id = :id{' for update' if for_update else ''}",
                             {"id": thread_id})
    return row is not None and row["busy_until"] == turn


async def end_turn(tx: Tx, thread_id: uuid.UUID, turn: datetime, listing_id: uuid.UUID | None) -> None:
    await tx.execute("update threads set busy_until = case when busy_until = :t then null else busy_until end, "
                     "listing_id = coalesce(listing_id, :l), updated_at = now() where id = :id",
                     {"id": thread_id, "t": turn, "l": listing_id})


async def stop_turn(tx: Tx, thread_id: uuid.UUID) -> None:
    await tx.execute("update threads set busy_until = null, updated_at = now() where id = :id", {"id": thread_id})


async def set_listing_status(tx: Tx, listing_id: uuid.UUID, status: str) -> None:
    await tx.execute("update threads set listing_status = :s, updated_at = now() where listing_id = :l",
                     {"s": status, "l": listing_id})


async def add_message(tx: Tx, thread_id: uuid.UUID, workspace_id: uuid.UUID, role: str,
                      parts: list[dict[str, Any]], message_id: uuid.UUID | None = None) -> uuid.UUID:
    row = await tx.fetch_one(
        "insert into messages (id, thread_id, workspace_id, role, parts) "
        "values (coalesce(:id, gen_random_uuid()), :t, :w, :r, cast(:p as jsonb)) returning id",
        {"id": message_id, "t": thread_id, "w": workspace_id, "r": role, "p": json.dumps(parts, default=str)})
    assert row is not None
    return uuid.UUID(str(row["id"]))


async def messages(tx: Tx, thread_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select id, role, parts, created_at from messages where thread_id = :t "
                              "order by created_at, id", {"t": thread_id})


async def add_proposal(tx: Tx, *, thread_id: uuid.UUID, workspace_id: uuid.UUID, listing_id: uuid.UUID,
                       base_version: int, operations: list[dict[str, Any]], changes: list[str],
                       diff: list[dict[str, Any]], created_by: uuid.UUID) -> dict[str, Any]:
    # Only the newest proposal can be approved: older pending ones are superseded.
    await tx.execute("update proposals set status = 'superseded', decided_at = now() "
                     "where thread_id = :t and status = 'pending'", {"t": thread_id})
    row = await tx.fetch_one(
        f"insert into proposals (thread_id, workspace_id, listing_id, base_version, operations, changes, diff, "
        f"created_by) values (:t, :w, :l, :v, cast(:o as jsonb), cast(:c as jsonb), cast(:d as jsonb), :u) "
        f"returning {_PROPOSAL}",
        {"t": thread_id, "w": workspace_id, "l": listing_id, "v": base_version, "o": json.dumps(operations),
         "c": json.dumps(changes), "d": json.dumps(diff), "u": created_by})
    assert row is not None
    return row


async def proposals(tx: Tx, thread_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_PROPOSAL} from proposals where thread_id = :t order by created_at",
                              {"t": thread_id})


async def proposal(tx: Tx, proposal_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_PROPOSAL} from proposals where id = :id{' for update' if for_update else ''}",
                              {"id": proposal_id})


async def decide(tx: Tx, proposal_id: uuid.UUID, status: str, *, by: uuid.UUID | None = None,
                 applied_version: int | None = None, error: str | None = None) -> dict[str, Any]:
    row = await tx.fetch_one(
        f"update proposals set status = :s, decided_by = coalesce(:by, decided_by), "
        f"decided_at = coalesce(decided_at, now()), applied_version = coalesce(:v, applied_version), "
        f"error = :e where id = :id returning {_PROPOSAL}",
        {"s": status, "by": by, "v": applied_version, "e": error, "id": proposal_id})
    assert row is not None
    return row
