"""SQL for the application schema only."""

from __future__ import annotations

import json
import uuid
from datetime import date, datetime
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.pagination import Position

_APP = ("id, workspace_id, job_id, candidate_id, resume_id, listing_title, company, candidate_name, candidate_email, "
        "pipeline_version, stages, current_ctc_lpa, expected_ctc_lpa, notice_period_days, current_city, "
        "willing_to_relocate, status, withdrawn_at, created_at, updated_at, outcome_released_at")
_RUN = ("id, application_id, workspace_id, job_id, candidate_id, node_type, position, status, score, ai_score, "
        "recommendation, reason, override_note, overridden_by, overridden_at, deadline, decided_by, decided_at, "
        "scored_at, extensions, created_at, updated_at")


async def create(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Insert an application. None when this candidate already applied to this listing."""
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k == "stages" else f":{k}" for k in fields)
    params = {**fields, "stages": json.dumps(fields["stages"])}
    return await tx.fetch_one(
        f"insert into applications ({cols}) values ({vals}) on conflict (job_id, candidate_id) do nothing "
        f"returning {_APP}", params)


async def get(tx: Tx, application_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_APP} from applications where id = :id{lock}", {"id": application_id})


async def by_candidate_and_job(tx: Tx, candidate_id: uuid.UUID, job_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_APP} from applications where candidate_id = :c and job_id = :j",
                              {"c": candidate_id, "j": job_id})


async def for_candidate(tx: Tx, candidate_id: uuid.UUID, *, job_id: uuid.UUID | None, before: Position | None,
                        limit: int, offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["candidate_id = :c"], {"c": candidate_id, "n": limit, "o": offset}
    if job_id:
        where.append("job_id = :j")
        params["j"] = job_id
    if before:
        where.append("(created_at, id) < (:at, :id)")
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all(f"select {_APP}, count(*) over () as total from applications where {' and '.join(where)} "
                              "order by created_at desc, id desc limit :n offset :o", params)


async def for_job(tx: Tx, job_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_APP} from applications where job_id = :j order by created_at", {"j": job_id})


async def by_ids(tx: Tx, application_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, Any]]:
    if not application_ids:
        return {}
    rows = await tx.fetch_all(f"select {_APP} from applications where id = any(:ids)", {"ids": application_ids})
    return {r["id"]: r for r in rows}


async def for_user(tx: Tx, user_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_APP} from applications where candidate_id = :c", {"c": user_id})


async def set_status(tx: Tx, application_id: uuid.UUID, status: str) -> None:
    await tx.execute(
        "update applications set status = :s, withdrawn_at = case when :s = 'withdrawn' then now() end, "
        "updated_at = now() where id = :id", {"s": status, "id": application_id})


async def anonymise(tx: Tx, application_id: uuid.UUID) -> None:
    """Account deleted: keep the decision record, drop what identifies the person."""
    await tx.execute(
        "update applications set candidate_name = '', candidate_email = '', current_ctc_lpa = null, "
        "expected_ctc_lpa = null, notice_period_days = null, current_city = '', willing_to_relocate = null, "
        "updated_at = now() where id = :id", {"id": application_id})


async def add_consent(tx: Tx, *, application_id: uuid.UUID, workspace_id: uuid.UUID, candidate_id: uuid.UUID,
                      kind: str, version: str) -> None:
    await tx.execute(
        "insert into consents (application_id, workspace_id, candidate_id, kind, version) "
        "values (:a, :w, :c, :k, :v) on conflict (application_id, kind) do nothing",
        {"a": application_id, "w": workspace_id, "c": candidate_id, "k": kind, "v": version})


async def withdraw_consents(tx: Tx, application_id: uuid.UUID) -> None:
    await tx.execute("update consents set withdrawn_at = now() where application_id = :a and withdrawn_at is null",
                     {"a": application_id})


async def overview(tx: Tx) -> list[dict[str, Any]]:
    """One row per listing the caller can see that has applicants, with who waits on the team. Someone waits when
    the furthest stage they reached is scored, failed or missed, and the listing is still open: the same rule as
    `decide`."""
    return await tx.fetch_all(
        "with here as ("
        " select a.id, a.job_id, a.status, a.outcome_released_at, r.node_type, r.status as run_status,"
        "  r.recommendation, coalesce(r.scored_at, r.updated_at) as since"
        " from applications a left join lateral ("
        "  select node_type, status, recommendation, scored_at, updated_at from stage_runs"
        "  where application_id = a.id order by position desc limit 1) r on true"
        "), marked as ("
        " select h.*, c.mode, c.cutoff_at, c.closed_at, c.settled_at, (c.job_id is null and h.status = 'active'"
        "  and h.node_type <> 'outcome' and h.run_status in ('scored', 'failed', 'missed')) is true as waiting"
        " from here h left join closures c on c.job_id = h.job_id"
        ") select job_id as listing_id, count(*) as applicants, count(*) filter (where waiting) as waiting,"
        " count(*) filter (where waiting and run_status = 'scored' and recommendation = 'advance') as recommended,"
        " min(since) filter (where waiting) as waiting_since,"
        " count(*) filter (where status = 'active' and node_type <> 'outcome'"
        "  and run_status in ('invited', 'in_progress', 'submitted')) as in_progress,"
        " count(*) filter (where status = 'active' and settled_at is not null and outcome_released_at is null)"
        "  as to_release,"
        " max(cutoff_at) filter (where mode = 'wait') as cutoff_at, max(closed_at) as closed_at"
        " from marked group by job_id order by min(since) filter (where waiting) nulls last, job_id", {})


async def consents(tx: Tx, application_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select kind, version, given_at, withdrawn_at from consents where application_id = :a",
                              {"a": application_id})


# ---- stage runs ---------------------------------------------------------------------------------


async def add_run(tx: Tx, *, app: dict[str, Any], node_type: str, position: int, status: str,
                  deadline: datetime | None) -> dict[str, Any] | None:
    return await tx.fetch_one(
        f"insert into stage_runs (application_id, workspace_id, job_id, candidate_id, node_type, position, status, "
        f"deadline) values (:a, :w, :j, :c, :n, :p, :s, :d) on conflict (application_id, node_type) do nothing "
        f"returning {_RUN}",
        {"a": app["id"], "w": app["workspace_id"], "j": app["job_id"], "c": app["candidate_id"], "n": node_type,
         "p": position, "s": status, "d": deadline})


async def run(tx: Tx, run_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_RUN} from stage_runs where id = :id{lock}", {"id": run_id})


async def run_for(tx: Tx, application_id: uuid.UUID, node_type: str, *,
                  for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_RUN} from stage_runs where application_id = :a and node_type = :n{lock}",
                              {"a": application_id, "n": node_type})


async def runs_for(tx: Tx, application_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    if not application_ids:
        return []
    return await tx.fetch_all(
        f"select {_RUN} from stage_runs where application_id = any(:ids) order by application_id, position",
        {"ids": application_ids})


async def runs_by_application(tx: Tx, application_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[dict[str, Any]]]:
    """Each application's runs in pipeline order; an empty list for one that has none."""
    grouped: dict[uuid.UUID, list[dict[str, Any]]] = {a: [] for a in application_ids}
    for r in await runs_for(tx, application_ids):
        grouped[r["application_id"]].append(r)
    return grouped


async def overdue_invites(tx: Tx, limit: int) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        f"select {_RUN} from stage_runs where status = 'invited' and deadline is not null and deadline < now() "
        f"order by deadline limit :n for update skip locked", {"n": limit})


async def update_run(tx: Tx, run_id: uuid.UUID, fields: dict[str, Any]) -> None:
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    await tx.execute(f"update stage_runs set {sets}, updated_at = now() where id = :id", {**fields, "id": run_id})


async def add_history(tx: Tx, run: dict[str, Any], to_status: str, *, actor: str, actor_id: uuid.UUID | None,
                      note: str | None = None, from_status: str | None = None) -> None:
    await tx.execute(
        "insert into stage_run_history (stage_run_id, workspace_id, candidate_id, from_status, to_status, actor, "
        "actor_id, note) values (:r, :w, :c, :f, :t, :a, :aid, :n)",
        {"r": run["id"], "w": run["workspace_id"], "c": run["candidate_id"],
         "f": from_status if from_status is not None else run.get("status"), "t": to_status, "a": actor,
         "aid": actor_id, "n": note})


async def history(tx: Tx, application_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select h.stage_run_id, r.node_type, h.from_status, h.to_status, h.actor, h.actor_id, h.note, h.at "
        "from stage_run_history h join stage_runs r on r.id = h.stage_run_id where r.application_id = :a "
        "order by h.at, h.id", {"a": application_id})


# ---- closing a listing ----------------------------------------------------------------------------

_CLOSURE = "job_id, workspace_id, mode, cutoff_at, closed_at, settled_at, applications"


async def upsert_closure(tx: Tx, *, job_id: uuid.UUID, workspace_id: uuid.UUID, mode: str,
                         cutoff_at: datetime | None) -> dict[str, Any] | None:
    """Record the close, or a switch from waiting to stopping now. A settled closure doesn't change."""
    return await tx.fetch_one(
        f"insert into closures (job_id, workspace_id, mode, cutoff_at) values (:j, :w, :m, :c) "
        f"on conflict (job_id) do update set mode = excluded.mode, cutoff_at = excluded.cutoff_at, updated_at = now() "
        f"where closures.settled_at is null returning {_CLOSURE}",
        {"j": job_id, "w": workspace_id, "m": mode, "c": cutoff_at})


async def closure(tx: Tx, job_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_CLOSURE} from closures where job_id = :j{lock}", {"j": job_id})


async def closures_past_cutoff(tx: Tx, limit: int = 50) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        f"select {_CLOSURE} from closures where settled_at is null and mode = 'wait' and cutoff_at < now() "
        f"order by cutoff_at limit :n", {"n": limit})


async def unsettled_closures(tx: Tx, limit: int = 50) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_CLOSURE} from closures where settled_at is null order by closed_at limit :n",
                              {"n": limit})


async def runs_to_stop(tx: Tx, job_id: uuid.UUID) -> list[dict[str, Any]]:
    """Runs of active applications that haven't started a timed stage: invited (not started) or missed."""
    cols = ", ".join(f"r.{c.strip()}" for c in _RUN.split(","))
    return await tx.fetch_all(
        f"select {cols} from stage_runs r join applications a on a.id = r.application_id "
        f"where r.job_id = :j and a.status = 'active' and r.node_type <> 'outcome' "
        f"and r.status in ('invited', 'missed') order by r.created_at for update of r", {"j": job_id})


async def open_runs(tx: Tx, job_id: uuid.UUID) -> int:
    """Runs still under way on a listing: invited, in progress or submitted (being scored). The outcome node is
    where finalists wait, not a stage they do."""
    row = await tx.fetch_one(
        "select count(*) as n from stage_runs r join applications a on a.id = r.application_id "
        "where r.job_id = :j and a.status = 'active' and r.node_type <> 'outcome' "
        "and r.status in ('invited', 'in_progress', 'submitted')", {"j": job_id})
    return int(row["n"]) if row else 0


async def settle(tx: Tx, job_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(
        f"update closures set settled_at = now(), updated_at = now(), applications = (select count(*) from "
        f"applications where job_id = :j) where job_id = :j and settled_at is null returning {_CLOSURE}",
        {"j": job_id})


async def mark_released(tx: Tx, job_id: uuid.UUID) -> int:
    rows = await tx.fetch_all(
        "update applications set outcome_released_at = now(), updated_at = now() where job_id = :j "
        "and outcome_released_at is null returning id", {"j": job_id})
    return len(rows)


# ---- the date candidates were given ----------------------------------------------------------------


async def reply_dates(tx: Tx, listings: list[tuple[uuid.UUID, uuid.UUID]]) -> dict[uuid.UUID, date]:
    """The date set for each (workspace, listing), by listing."""
    if not listings:
        return {}
    rows = await tx.fetch_all(
        "select workspace_id, job_id, reply_by from reply_dates where job_id = any(cast(:j as uuid[]))",
        {"j": [str(j) for _, j in listings]})
    wanted = set(listings)
    return {r["job_id"]: r["reply_by"] for r in rows if (r["workspace_id"], r["job_id"]) in wanted}


async def set_reply_date(tx: Tx, workspace_id: uuid.UUID, job_id: uuid.UUID, reply_by: date | None) -> None:
    if reply_by is None:
        await tx.execute("delete from reply_dates where workspace_id = :w and job_id = :j",
                         {"w": workspace_id, "j": job_id})
        return
    await tx.execute(
        "insert into reply_dates (workspace_id, job_id, reply_by) values (:w, :j, :d) "
        "on conflict (workspace_id, job_id) do update set reply_by = excluded.reply_by, updated_at = now()",
        {"w": workspace_id, "j": job_id, "d": reply_by})


# ---- plan stub (when PLAN_URL is empty: unit tests, or running without the plan service) ------------


async def stub_admit(tx: Tx, job_id: uuid.UUID, workspace_id: uuid.UUID, cap: int) -> bool:
    row = await tx.fetch_one(
        "insert into plan_stub_applicants (job_id, workspace_id, admitted) values (:j, :w, 1) "
        "on conflict (job_id) do update set admitted = plan_stub_applicants.admitted + 1, updated_at = now() "
        "where plan_stub_applicants.admitted < :cap returning admitted",
        {"j": job_id, "w": workspace_id, "cap": cap})
    return row is not None
