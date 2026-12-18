"""SQL for the assessment schema only."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_POOL = ("job_id, pipeline_version, workspace_id, status, reason, config, dropped, model_id, prompt_version, "
         "created_at, ready_at")
_QUESTION = ("id, job_id, pipeline_version, kind, prompt, options, answer_index, explanation, rubric, difficulty, "
             "skill, source, position")
_ATTEMPT = ("id, stage_run_id, application_id, workspace_id, job_id, candidate_id, pipeline_version, status, "
            "question_ids, time_limit_minutes, window_closes_at, started_at, deadline_at, submitted_at, submitted_by, "
            "resumes, score, grade, flags, reason, model_id, prompt_version, graded_at, created_at")


# ---- pools ----------------------------------------------------------------------------------------


async def lock_pool(tx: Tx, job_id: uuid.UUID, version: int) -> None:
    """One generation per pool at a time: a second consumer waits here, then finds the pool ready."""
    await tx.execute("select pg_advisory_xact_lock(hashtextextended(:k, 0))", {"k": f"pool:{job_id}:{version}"})


async def pool(tx: Tx, job_id: uuid.UUID, version: int) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_POOL} from pools where job_id = :j and pipeline_version = :v",
                              {"j": job_id, "v": version})


async def latest_pool(tx: Tx, job_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_POOL} from pools where job_id = :j order by pipeline_version desc limit 1",
                              {"j": job_id})


async def save_pool(tx: Tx, *, job_id: uuid.UUID, version: int, workspace_id: uuid.UUID, status: str,
                    config: dict[str, Any], reason: str | None = None, dropped: list[dict[str, Any]] | None = None,
                    model_id: str | None = None, prompt_version: str | None = None) -> dict[str, Any]:
    row = await tx.fetch_one(
        f"insert into pools (job_id, pipeline_version, workspace_id, status, reason, config, dropped, model_id, "
        f"prompt_version, ready_at) values (:j, :v, :w, :s, :r, cast(:c as jsonb), cast(:d as jsonb), :m, :p, "
        f"case when :s = 'ready' then now() end) "
        f"on conflict (job_id, pipeline_version) do update set status = excluded.status, reason = excluded.reason, "
        f"config = excluded.config, dropped = excluded.dropped, model_id = excluded.model_id, "
        f"prompt_version = excluded.prompt_version, ready_at = excluded.ready_at returning {_POOL}",
        {"j": job_id, "v": version, "w": workspace_id, "s": status, "r": reason, "c": json.dumps(config),
         "d": json.dumps(dropped or []), "m": model_id, "p": prompt_version})
    assert row is not None
    return row


async def add_questions(tx: Tx, *, job_id: uuid.UUID, version: int, workspace_id: uuid.UUID,
                        questions: list[dict[str, Any]]) -> None:
    await tx.execute("delete from questions where job_id = :j and pipeline_version = :v", {"j": job_id, "v": version})
    for i, q in enumerate(questions):
        await tx.execute(
            "insert into questions (job_id, pipeline_version, workspace_id, kind, prompt, options, answer_index, "
            "explanation, rubric, difficulty, skill, position) values (:j, :v, :w, :k, :p, cast(:o as jsonb), :a, "
            ":e, cast(:r as jsonb), :d, :s, :i)",
            {"j": job_id, "v": version, "w": workspace_id, "k": q["kind"], "p": q["prompt"],
             "o": json.dumps(q.get("options") or []), "a": q.get("answer_index") if q["kind"] == "mcq" else None,
             "e": q.get("explanation") or "", "r": json.dumps(q.get("rubric") or []), "d": q["difficulty"],
             "s": q.get("skill") or "", "i": i})


async def pool_questions(tx: Tx, job_id: uuid.UUID, version: int) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_QUESTION} from questions where job_id = :j and pipeline_version = :v "
                              f"order by position", {"j": job_id, "v": version})


async def questions_by_id(tx: Tx, ids: list[str]) -> list[dict[str, Any]]:
    """The questions in the order of `ids`."""
    if not ids:
        return []
    rows = await tx.fetch_all(f"select {_QUESTION} from questions where id = any(cast(:ids as uuid[]))",
                              {"ids": ids})
    by_id = {str(r["id"]): r for r in rows}
    return [by_id[i] for i in ids if i in by_id]


async def waiting_pools(tx: Tx, limit: int = 20) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_POOL} from pools where status = 'waiting_budget' order by created_at "
                              f"limit :n", {"n": limit})


# ---- attempts -------------------------------------------------------------------------------------


async def add_attempt(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Create the attempt for a stage run. None when it already exists."""
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k == "question_ids" else f":{k}" for k in fields)
    params = {k: (json.dumps(v) if k == "question_ids" else v) for k, v in fields.items()}
    return await tx.fetch_one(f"insert into attempts ({cols}) values ({vals}) on conflict (stage_run_id) do nothing "
                              f"returning {_ATTEMPT}", params)


async def attempt_for_application(tx: Tx, application_id: uuid.UUID, *, for_update: bool = False
                                  ) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_ATTEMPT} from attempts where application_id = :a{lock}", {"a": application_id})


async def attempt(tx: Tx, attempt_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_ATTEMPT} from attempts where id = :id{lock}", {"id": attempt_id})


async def update_attempt(tx: Tx, attempt_id: uuid.UUID, fields: dict[str, Any]) -> dict[str, Any]:
    jsonb = {"question_ids", "grade"}
    sets = ", ".join(f"{k} = cast(:{k} as jsonb)" if k in jsonb else f"{k} = :{k}" for k in fields)
    params = {k: (json.dumps(v, default=str) if k in jsonb else v) for k, v in fields.items()}
    row = await tx.fetch_one(f"update attempts set {sets} where id = :id returning {_ATTEMPT}",
                             {**params, "id": attempt_id})
    assert row is not None
    return row


async def expired_attempts(tx: Tx, grace_seconds: int, limit: int = 200) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select id from attempts where status = 'in_progress' and deadline_at + make_interval(secs => :g) < now() "
        "order by deadline_at limit :n", {"g": grace_seconds, "n": limit})


async def ungraded_attempts(tx: Tx, older_than_seconds: int, limit: int = 50) -> list[dict[str, Any]]:
    """Submitted but not graded: waiting for the AI budget, or a grading run that never finished."""
    return await tx.fetch_all(
        f"select {_ATTEMPT} from attempts where status = 'submitted' "
        f"and submitted_at < now() - make_interval(secs => :s) order by submitted_at limit :n",
        {"s": older_than_seconds, "n": limit})


async def attempts_for_candidate(tx: Tx, candidate_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_ATTEMPT} from attempts where candidate_id = :c", {"c": candidate_id})


async def attempt_stats(tx: Tx, job_id: uuid.UUID) -> dict[str, int]:
    rows = await tx.fetch_all("select status, count(*) as n from attempts where job_id = :j group by status",
                              {"j": job_id})
    return {r["status"]: int(r["n"]) for r in rows}


# ---- answers --------------------------------------------------------------------------------------


async def save_answer(tx: Tx, attempt: dict[str, Any], question_id: str, *, choice: int | None, text: str | None,
                      seq: int) -> bool:
    """Keep the newest save per question: an older one that arrives late is ignored (False)."""
    row = await tx.fetch_one(
        "insert into answers (attempt_id, question_id, workspace_id, candidate_id, choice, text, seq) "
        "values (:a, :q, :w, :c, :ch, :t, :s) on conflict (attempt_id, question_id) do update set "
        "choice = excluded.choice, text = excluded.text, seq = excluded.seq, saved_at = now() "
        "where answers.seq <= excluded.seq returning question_id",
        {"a": attempt["id"], "q": question_id, "w": attempt["workspace_id"], "c": attempt["candidate_id"],
         "ch": choice, "t": text, "s": seq})
    return row is not None


async def answers(tx: Tx, attempt_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select question_id, choice, text, seq, saved_at from answers where attempt_id = :a",
                              {"a": attempt_id})


async def erase_for(tx: Tx, candidate_id: uuid.UUID) -> None:
    """Account deleted: written answers and quotes go; the de-identified score and per-question marks stay."""
    await tx.execute("update answers set text = case when text is null then null else '' end "
                     "where candidate_id = :c", {"c": candidate_id})
    await tx.execute(
        "update attempts set grade = jsonb_set(grade, '{results}', (select coalesce(jsonb_agg("
        "case when r->>'kind' = 'open' then r || jsonb_build_object('text', '', 'feedback', '', 'points', "
        "(select coalesce(jsonb_agg(p || jsonb_build_object('quote', '')), '[]') "
        "from jsonb_array_elements(r->'points') p)) else r end), '[]') "
        "from jsonb_array_elements(grade->'results') r)) where candidate_id = :c and grade is not null",
        {"c": candidate_id})
