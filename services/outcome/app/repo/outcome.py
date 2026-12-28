"""SQL for the outcome schema only."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_REPORT = ("job_id, workspace_id, listing_title, company, pipeline_version, status, nodes, candidates, frozen_at, "
           "ready_at, released_at, released_by")
_FINAL = ("application_id, job_id, workspace_id, candidate_id, candidate_name, status, absolute, coverage_done, "
          "coverage_total, stages, pool_key, pool_label, pool_size, rank, percentile, reached_final, resume_score, "
          "suggested, frozen_at")
_MSG = ("application_id, job_id, workspace_id, candidate_id, listing_title, company, stage_summary, decision, status, "
        "body, ai_body, citations, draft_flags, claimed_at, drafted_at, model_id, prompt_version, edited_by, "
        "edited_at, released_at")

# The hiring team's table: whoever reached the final step first, then the most steps completed, then rank; candidates
# without a score and withdrawn ones last. The same order as `scores.order`, which sorts the live ones.
_ORDER = ("case when f.status <> 'active' then 3 when f.absolute is null then 2 when f.reached_final then 0 "
          "else 1 end, "
          "case when f.status = 'active' and f.absolute is not null then -f.coverage_done else 0 end, "
          "case when f.status = 'active' and f.absolute is not null then coalesce(f.rank, 0) else 0 end, "
          'f.candidate_name collate "C", f.application_id')


async def report(tx: Tx, job_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_REPORT} from reports where job_id = :j{lock}", {"j": job_id})


async def add_report(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Freeze a listing's report once: None when it is already frozen."""
    params = {**fields, "nodes": json.dumps(fields["nodes"])}
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k == "nodes" else f":{k}" for k in fields)
    return await tx.fetch_one(f"insert into reports ({cols}) values ({vals}) on conflict (job_id) do nothing "
                              f"returning {_REPORT}", params)


async def add_final(tx: Tx, fields: dict[str, Any]) -> None:
    params = {**fields, "stages": json.dumps(fields["stages"])}
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k == "stages" else f":{k}" for k in fields)
    await tx.execute(f"insert into final_reports ({cols}) values ({vals}) on conflict do nothing", params)


async def add_message(tx: Tx, fields: dict[str, Any]) -> None:
    params = {**fields, "stage_summary": json.dumps(fields["stage_summary"])}
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k == "stage_summary" else f":{k}" for k in fields)
    await tx.execute(f"insert into messages ({cols}) values ({vals}) on conflict do nothing", params)


async def finals(tx: Tx, job_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_FINAL} from final_reports f where job_id = :j order by {_ORDER}",
                              {"j": job_id})


async def finals_count(tx: Tx, job_id: uuid.UUID) -> int:
    row = await tx.fetch_one("select count(*) as n from final_reports where job_id = :j", {"j": job_id})
    return int(row["n"]) if row else 0


async def finals_page(tx: Tx, job_id: uuid.UUID, *, offset: int, limit: int) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_FINAL} from final_reports f where job_id = :j order by {_ORDER} "
                              "limit :n offset :o", {"j": job_id, "n": limit, "o": offset})


async def neighbours(tx: Tx, job_id: uuid.UUID, application_id: uuid.UUID) -> list[dict[str, Any]]:
    """The candidate and those before and after them among the people who get a message, in the table's order, each
    with their `place` and the `total`. Empty when this candidate gets no message."""
    return await tx.fetch_all(
        f"with told as (select f.application_id, f.candidate_name, row_number() over (order by {_ORDER}) as place, "
        "count(*) over () as total from final_reports f join messages m on m.application_id = f.application_id "
        "where f.job_id = :j) select t.* from told t join told me on me.application_id = :a "
        "where t.place between me.place - 1 and me.place + 1 order by t.place", {"j": job_id, "a": application_id})


async def final(tx: Tx, application_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_FINAL} from final_reports where application_id = :a", {"a": application_id})


async def messages_for(tx: Tx, application_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, Any]]:
    if not application_ids:
        return {}
    rows = await tx.fetch_all(f"select {_MSG} from messages where application_id = any(:ids)", {"ids": application_ids})
    return {r["application_id"]: r for r in rows}


async def decision_counts(tx: Tx, job_id: uuid.UUID) -> dict[str, int]:
    rows = await tx.fetch_all("select decision, count(*) as n from messages where job_id = :j group by decision",
                              {"j": job_id})
    return {r["decision"]: int(r["n"]) for r in rows}


async def message(tx: Tx, application_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_MSG} from messages where application_id = :a{lock}", {"a": application_id})


async def claim_pending(tx: Tx, job_id: uuid.UUID, limit: int) -> list[dict[str, Any]]:
    """Pending drafts nobody is working on (or whose worker stopped ten minutes ago), claimed for this run."""
    return await tx.fetch_all(
        f"update messages set claimed_at = now(), updated_at = now() where application_id in ("
        f"select application_id from messages where job_id = :j and status = 'pending' and "
        f"(claimed_at is null or claimed_at < now() - interval '10 minutes') order by application_id limit :n "
        f"for update skip locked) returning {_MSG}", {"j": job_id, "n": limit})


async def pending_count(tx: Tx, job_id: uuid.UUID) -> int:
    row = await tx.fetch_one("select count(*) as n from messages where job_id = :j and status = 'pending'",
                             {"j": job_id})
    return int(row["n"]) if row else 0


async def listings_with_pending(tx: Tx, limit: int = 20) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select job_id, workspace_id from messages where status = 'pending' and "
        "(claimed_at is null or claimed_at < now() - interval '10 minutes') group by job_id, workspace_id limit :n",
        {"n": limit})


async def save_draft(tx: Tx, application_id: uuid.UUID, fields: dict[str, Any]) -> bool:
    """Store a finished draft unless the message changed meanwhile (edited, redecided or released)."""
    params = {**fields, "a": application_id, "citations": json.dumps(fields["citations"]),
              "draft_flags": json.dumps(fields["draft_flags"])}
    row = await tx.fetch_one(
        "update messages set status = :status, body = :body, ai_body = :body, citations = cast(:citations as jsonb), "
        "draft_flags = cast(:draft_flags as jsonb), drafted_at = now(), model_id = :model_id, "
        "prompt_version = :prompt_version, claimed_at = null, updated_at = now() "
        "where application_id = :a and status = 'pending' and decision = :decision and released_at is null "
        "returning application_id", params)
    return row is not None


async def update_message(tx: Tx, application_id: uuid.UUID, fields: dict[str, Any]) -> dict[str, Any] | None:
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    return await tx.fetch_one(f"update messages set {sets}, updated_at = now() where application_id = :a "
                              f"returning {_MSG}", {**fields, "a": application_id})


async def mark_ready(tx: Tx, job_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"update reports set ready_at = now(), updated_at = now() where job_id = :j and "
                              f"ready_at is null returning {_REPORT}", {"j": job_id})


async def release(tx: Tx, job_id: uuid.UUID, actor_id: uuid.UUID) -> list[dict[str, Any]]:
    await tx.execute("update reports set status = 'released', released_at = now(), released_by = :u, "
                     "updated_at = now() where job_id = :j", {"j": job_id, "u": actor_id})
    return await tx.fetch_all("update messages set released_at = now(), updated_at = now() where job_id = :j "
                              "and released_at is null returning application_id, candidate_id", {"j": job_id})


async def for_candidate(tx: Tx, candidate_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_MSG} from messages where candidate_id = :c", {"c": candidate_id})


async def erase_candidate(tx: Tx, candidate_id: uuid.UUID) -> None:
    """Account deleted: drop the name and the feedback text; the decision and scores stay for the hiring record."""
    await tx.execute("update final_reports set candidate_name = '' where candidate_id = :c", {"c": candidate_id})
    await tx.execute("update messages set body = '', ai_body = null, citations = '[]', updated_at = now() "
                     "where candidate_id = :c", {"c": candidate_id})


async def decisions(tx: Tx, job_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    """Frozen decisions and absolute scores for analytics: no names, no messages, no ranks."""
    return await tx.fetch_all(
        "select f.job_id as listing_id, f.application_id, f.status, f.absolute, m.decision, "
        "(m.released_at is not null) as released from final_reports f "
        "left join messages m on m.application_id = f.application_id where f.job_id = any(:ids)", {"ids": job_ids})
