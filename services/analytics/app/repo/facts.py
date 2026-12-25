"""SQL for the analytics read models. Writes come from events (system claims) and always upsert: events arrive
out of order and more than once, so each one fills in only what it knows and never moves a time backwards."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from hirevine_core.db import Tx

# ---- writes (events) ---------------------------------------------------------------------------------------------


async def listing(tx: Tx, listing_id: uuid.UUID, workspace_id: uuid.UUID, **fields: Any) -> None:
    """Upsert a listing with whichever fields the event carries. Times keep their first value."""
    cols = ["listing_id", "workspace_id", *fields]
    keep_first = {"published_at", "closed_at", "settled_at", "ready_at", "released_at"}
    sets = [f"{k} = coalesce(listings.{k}, excluded.{k})" if k in keep_first else f"{k} = excluded.{k}"
            for k in fields]
    await tx.execute(
        f"insert into listings ({', '.join(cols)}) values ({', '.join(':' + c for c in cols)}) "
        f"on conflict (listing_id) do update set {', '.join([*sets, 'updated_at = now()'])}",
        {"listing_id": listing_id, "workspace_id": workspace_id, **fields})


async def application(tx: Tx, data: dict[str, Any], workspace_id: uuid.UUID, at: datetime) -> None:
    await tx.execute(
        "insert into applications (application_id, listing_id, workspace_id, candidate_id, applied_at) "
        "values (:a, :l, :w, :c, :at) on conflict (application_id) do update set applied_at = "
        "least(applications.applied_at, excluded.applied_at)",
        {"a": data["application_id"], "l": data["listing_id"], "w": workspace_id, "c": data["candidate_id"],
         "at": at})


async def application_update(tx: Tx, application_id: Any, **fields: Any) -> None:
    sets = ", ".join(f"{k} = coalesce({k}, :{k})" for k in fields)
    await tx.execute(f"update applications set {sets} where application_id = :a", {"a": application_id, **fields})


async def released(tx: Tx, application_ids: list[str], at: datetime) -> None:
    if application_ids:
        await tx.execute("update applications set released_at = coalesce(released_at, :at) "
                         "where application_id = any(cast(:ids as uuid[]))", {"ids": application_ids, "at": at})


# Times keep the first value seen; everything else takes the event's value when it has one.
_FIRST = {"invited_at", "started_at", "submitted_at", "extended_at", "scored_at", "decided_at"}


async def stage(tx: Tx, data: dict[str, Any], workspace_id: uuid.UUID, **fields: Any) -> None:
    """Upsert one stage run (application + node) with what this event knows."""
    base = {"application_id": data["application_id"], "node_type": data["node_type"],
            "listing_id": data["listing_id"], "workspace_id": workspace_id}
    if data.get("stage_run_id"):
        base["stage_run_id"] = data["stage_run_id"]
    row = {**base, **{k: v for k, v in fields.items() if v is not None}}
    cols = list(row)
    updates = [f"{k} = coalesce(stage_runs.{k}, excluded.{k})" if k in _FIRST else f"{k} = excluded.{k}"
               for k in cols if k not in ("application_id", "node_type", "listing_id", "workspace_id")]
    conflict = f"do update set {', '.join(updates)}" if updates else "do nothing"
    await tx.execute(
        f"insert into stage_runs ({', '.join(cols)}) values ({', '.join(':' + c for c in cols)}) "
        f"on conflict (application_id, node_type) {conflict}", row)


async def usage(tx: Tx, event_id: uuid.UUID, workspace_id: uuid.UUID | None, subject: str, service: str,
                at: datetime, item: dict[str, Any], cost: Decimal) -> None:
    try:
        subj: uuid.UUID | None = uuid.UUID(subject)
    except ValueError:
        subj = None
    await tx.execute(
        "insert into ai_usage (event_id, task, model, workspace_id, subject, service, at, calls, input_tokens, "
        "output_tokens, cost_inr) values (:e, :t, :m, :w, :s, :svc, :at, :c, :i, :o, :cost) "
        "on conflict (event_id, task, model) do nothing",
        {"e": event_id, "t": item["task"], "m": item["model"], "w": workspace_id, "s": subj, "svc": service,
         "at": at, "c": item["calls"], "i": item["input_tokens"], "o": item["output_tokens"], "cost": cost})


async def erase_candidate(tx: Tx, candidate_id: uuid.UUID) -> None:
    """The candidate deleted their account: their applications and stage runs go; counts drop by one."""
    await tx.execute("delete from stage_runs where application_id in "
                     "(select application_id from applications where candidate_id = :c)", {"c": candidate_id})
    await tx.execute("delete from applications where candidate_id = :c", {"c": candidate_id})


# ---- reads (as the manager, under RLS) ---------------------------------------------------------------------------


async def listings(tx: Tx, listing_ids: list[uuid.UUID] | None = None) -> list[dict[str, Any]]:
    where = "where listing_id = any(:ids)" if listing_ids is not None else ""
    return await tx.fetch_all(f"select * from listings {where} order by published_at desc nulls last",
                              {"ids": listing_ids} if listing_ids is not None else {})


async def applications(tx: Tx, listing_id: uuid.UUID | None = None) -> list[dict[str, Any]]:
    where = "where listing_id = :l" if listing_id else ""
    return await tx.fetch_all(f"select application_id, listing_id, applied_at, withdrawn_at, released_at "
                              f"from applications {where}", {"l": listing_id} if listing_id else {})


async def stage_runs(tx: Tx, listing_id: uuid.UUID | None = None) -> list[dict[str, Any]]:
    where = "where listing_id = :l" if listing_id else ""
    return await tx.fetch_all(f"select * from stage_runs {where}", {"l": listing_id} if listing_id else {})


# ---- reads (platform staff, system claims) -----------------------------------------------------------------------


async def cost_by_listing(tx: Tx, since: datetime, workspace_id: uuid.UUID | None) -> list[dict[str, Any]]:
    """AI cost per listing since `since`: usage on an application counts for its listing, usage on a listing
    (builder, question pool, outcome drafts) counts directly. Usage whose subject is neither stays unassigned."""
    return await tx.fetch_all(
        """
        with u as (
          select coalesce(a.listing_id, l.listing_id) as listing_id, u.workspace_id, u.service, u.task, u.calls,
                 u.input_tokens, u.output_tokens, u.cost_inr
          from ai_usage u
          left join applications a on a.application_id = u.subject
          left join listings l on l.listing_id = u.subject
          where u.at >= :since and (cast(:w as uuid) is null or u.workspace_id = cast(:w as uuid))
        )
        select listing_id, max(cast(workspace_id as text)) as workspace_id, sum(calls) as calls,
               sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens, sum(cost_inr) as cost_inr,
               jsonb_object_agg(service, svc_cost) as by_service
        from (select listing_id, workspace_id, service, sum(calls) as calls, sum(input_tokens) as input_tokens,
                     sum(output_tokens) as output_tokens, sum(cost_inr) as cost_inr, sum(cost_inr) as svc_cost
              from u group by listing_id, workspace_id, service) s
        group by listing_id
        """, {"since": since, "w": workspace_id})


async def candidates_by_listing(tx: Tx, listing_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    rows = await tx.fetch_all("select listing_id, count(*) as n from applications where listing_id = any(:ids) "
                              "group by listing_id", {"ids": listing_ids})
    return {r["listing_id"]: int(r["n"]) for r in rows}


async def voice_minutes_by_listing(tx: Tx, listing_ids: list[uuid.UUID]) -> dict[uuid.UUID, float]:
    rows = await tx.fetch_all(
        "select listing_id, sum(extract(epoch from (submitted_at - started_at)) / 60.0) as minutes "
        "from stage_runs where node_type = 'ai_interview' and mode = 'voice' and started_at is not null "
        "and submitted_at is not null and listing_id = any(:ids) group by listing_id", {"ids": listing_ids})
    return {r["listing_id"]: float(r["minutes"] or 0) for r in rows}


async def voice_minutes_since(tx: Tx, since: datetime) -> float:
    row = await tx.fetch_one(
        "select sum(extract(epoch from (submitted_at - started_at)) / 60.0) as minutes from stage_runs "
        "where node_type = 'ai_interview' and mode = 'voice' and started_at >= :since and submitted_at is not null",
        {"since": since})
    return float(row["minutes"] or 0) if row else 0.0
