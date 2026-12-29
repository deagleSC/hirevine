"""SQL for saved reports and the decision log, as the manager under RLS."""

from __future__ import annotations

import json
import uuid
from datetime import date, datetime
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.pagination import Position

_HEAD = "id, kind, start_day, end_day, listing_ids, created_by, created_at"


async def save(tx: Tx, *, workspace_id: uuid.UUID, kind: str, start: date, end: date,
               listing_ids: list[uuid.UUID] | None, content: dict[str, Any], created_by: uuid.UUID) -> dict[str, Any]:
    row = await tx.fetch_one(
        "insert into reports (workspace_id, kind, start_day, end_day, listing_ids, content, created_by) "
        "values (:w, :k, :s, :e, cast(:l as uuid[]), cast(:c as jsonb), :by) returning *",
        {"w": workspace_id, "k": kind, "s": start, "e": end, "l": listing_ids, "c": json.dumps(content),
         "by": created_by})
    assert row is not None
    return row


async def page(tx: Tx, limit: int, after: Position | None, offset: int = 0) -> list[dict[str, Any]]:
    where = "where (created_at, id) < (:at, :id)" if after else ""
    return await tx.fetch_all(f"select {_HEAD}, count(*) over () as total from reports {where} "
                              "order by created_at desc, id desc limit :n offset :o",
                              {"n": limit, "o": offset, **({"at": after[0], "id": after[1]} if after else {})})


async def get(tx: Tx, report_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one("select * from reports where id = :id", {"id": report_id})


async def delete(tx: Tx, report_id: uuid.UUID) -> bool:
    return await tx.fetch_one("delete from reports where id = :id returning id", {"id": report_id}) is not None


async def forget_author(tx: Tx, user_id: uuid.UUID) -> None:
    await tx.execute("update reports set created_by = null where created_by = :u", {"u": user_id})


async def decisions(tx: Tx, *, since: datetime, until: datetime, listing_ids: list[uuid.UUID] | None, limit: int,
                    after: Position | None) -> list[dict[str, Any]]:
    """Decisions made from `since` up to `until`, oldest first."""
    where = ["decided_at >= :since", "decided_at < :until", "decision is not null", "stage_run_id is not null"]
    params: dict[str, Any] = {"since": since, "until": until, "n": limit}
    if listing_ids is not None:
        where.append("listing_id = any(:ids)")
        params["ids"] = listing_ids
    if after:
        where.append("(decided_at, stage_run_id) > (:at, :id)")
        params |= {"at": after[0], "id": after[1]}
    return await tx.fetch_all(
        "select stage_run_id as id, application_id, listing_id, node_type, score_status, score, recommendation, "
        f"decision, decided_by, decided_at from stage_runs where {' and '.join(where)} "
        "order by decided_at, stage_run_id limit :n", params)
