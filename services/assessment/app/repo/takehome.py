"""SQL for the take-home tables of the assessment schema."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_BRIEF = ("job_id, pipeline_version, workspace_id, brief, rubric, submission_types, deadline_days, effort_hours, "
          "created_at")
_TAKEHOME = ("id, stage_run_id, application_id, workspace_id, job_id, candidate_id, pipeline_version, status, "
             "deadline_at, extensions, extended_at, kind, url, repo_full_name, commit_sha, storage_key, filename, "
             "size_bytes, submitted_at, rejections, score, review, flags, reason, model_id, prompt_version, "
             "reviewed_at, created_at")
_JSONB = {"rubric", "rejections", "review"}


def _params(fields: dict[str, Any]) -> dict[str, Any]:
    return {k: (json.dumps(v, default=str) if k in _JSONB else v) for k, v in fields.items()}


def _val(k: str) -> str:
    return f"cast(:{k} as jsonb)" if k in _JSONB else f":{k}"


# ---- briefs ---------------------------------------------------------------------------------------


async def brief(tx: Tx, job_id: uuid.UUID, version: int) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_BRIEF} from takehome_briefs where job_id = :j and pipeline_version = :v",
                              {"j": job_id, "v": version})


async def save_brief(tx: Tx, fields: dict[str, Any]) -> dict[str, Any]:
    """Keep the first copy of a version's brief: a version never changes once published."""
    cols = ", ".join(fields)
    await tx.execute(f"insert into takehome_briefs ({cols}) values ({', '.join(_val(k) for k in fields)}) "
                     f"on conflict (job_id, pipeline_version) do nothing", _params(fields))
    row = await brief(tx, fields["job_id"], fields["pipeline_version"])
    assert row is not None
    return row


# ---- take-homes -----------------------------------------------------------------------------------


async def add(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    """The take-home for a stage run; None when it already exists (a repeated invite)."""
    cols = ", ".join(fields)
    return await tx.fetch_one(f"insert into takehomes ({cols}) values ({', '.join(_val(k) for k in fields)}) "
                              f"on conflict (stage_run_id) do nothing returning {_TAKEHOME}", _params(fields))


async def get(tx: Tx, takehome_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_TAKEHOME} from takehomes where id = :id{lock}", {"id": takehome_id})


async def for_application(tx: Tx, application_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_TAKEHOME} from takehomes where application_id = :a{lock}",
                              {"a": application_id})


async def for_stage_run(tx: Tx, stage_run_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_TAKEHOME} from takehomes where stage_run_id = :s{lock}",
                              {"s": stage_run_id})


async def update(tx: Tx, takehome_id: uuid.UUID, fields: dict[str, Any]) -> dict[str, Any]:
    sets = ", ".join(f"{k} = {_val(k)}" for k in fields)
    row = await tx.fetch_one(f"update takehomes set {sets} where id = :id returning {_TAKEHOME}",
                             {**_params(fields), "id": takehome_id})
    assert row is not None
    return row


async def add_rejection(tx: Tx, takehome_id: uuid.UUID, rejection: dict[str, Any]) -> dict[str, Any]:
    """Record a refused try; only the last 20 are kept."""
    row = await tx.fetch_one(
        f"update takehomes set rejections = (select coalesce(jsonb_agg(e order by n), '[]') from ("
        f"select e, n from jsonb_array_elements(rejections || jsonb_build_array(cast(:r as jsonb))) "
        f"with ordinality as t(e, n) order by n desc limit 20) last) where id = :id returning {_TAKEHOME}",
        {"r": json.dumps(rejection, default=str), "id": takehome_id})
    assert row is not None
    return row


async def unreviewed(tx: Tx, older_than_seconds: int, limit: int = 20) -> list[dict[str, Any]]:
    """Submitted and not yet reviewed: waiting for the AI budget, or a review that never finished."""
    return await tx.fetch_all(
        f"select {_TAKEHOME} from takehomes where status = 'submitted' "
        f"and submitted_at < now() - make_interval(secs => :s) order by submitted_at limit :n",
        {"s": older_than_seconds, "n": limit})


async def for_candidate(tx: Tx, candidate_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_TAKEHOME} from takehomes where candidate_id = :c", {"c": candidate_id})


async def erase_for(tx: Tx, candidate_id: uuid.UUID) -> list[str]:
    """Account deleted: links, file names, quotes and feedback go; the de-identified score and levels stay.
    Returns the storage keys of documents to delete."""
    rows = await tx.fetch_all("select storage_key from takehomes where candidate_id = :c and storage_key is not null",
                              {"c": candidate_id})
    await tx.execute(
        "update takehomes set url = null, repo_full_name = null, filename = null, rejections = '[]', "
        "storage_key = case when kind = 'document' then 'erased' else null end, "
        "review = case when review is null then null else jsonb_set(review - 'files', '{items}', "
        "(select coalesce(jsonb_agg(i || jsonb_build_object('evidence', '[]'::jsonb, 'feedback', '')), '[]') "
        "from jsonb_array_elements(review->'items') i)) end where candidate_id = :c",
        {"c": candidate_id})
    return [r["storage_key"] for r in rows]
