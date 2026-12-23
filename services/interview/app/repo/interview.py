"""SQL for the interview schema only."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_PLAN = ("stage_run_id, application_id, workspace_id, job_id, pipeline_version, status, themes, context, "
         "context_flags, title, model_id, prompt_version, created_at")
_SESSION = ("id, stage_run_id, application_id, workspace_id, job_id, candidate_id, pipeline_version, status, mode, "
            "duration_minutes, window_closes_at, started_at, ends_at, submitted_at, submitted_by, ended_reason, "
            "room_name, rejoins, disconnects, mode_switches, device_check, state, score, result, flags, reason, "
            "model_id, prompt_version, scored_at, created_at, warnings")
_TURN = "session_id, ordinal, speaker, kind, text, mode, theme_id, excerpts, fallback, at"
_JSONB_SESSION = {"device_check", "state", "result", "warnings"}


def _dump(v: Any) -> str:
    return json.dumps(v, default=str)


# ---- plans ----------------------------------------------------------------------------------------


async def plan(tx: Tx, stage_run_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_PLAN} from plans where stage_run_id = :s", {"s": stage_run_id})


async def save_plan(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Store the plan for a stage run. None when one already exists (a repeated invite)."""
    jsonb = {"themes", "context_flags"}
    cols = ", ".join(fields)
    vals = ", ".join(f"cast(:{k} as jsonb)" if k in jsonb else f":{k}" for k in fields)
    params = {k: (_dump(v) if k in jsonb else v) for k, v in fields.items()}
    return await tx.fetch_one(f"insert into plans ({cols}) values ({vals}) on conflict (stage_run_id) do nothing "
                              f"returning {_PLAN}", params)


# ---- sessions -------------------------------------------------------------------------------------


async def add_session(tx: Tx, fields: dict[str, Any]) -> dict[str, Any] | None:
    cols = ", ".join(fields)
    vals = ", ".join(f":{k}" for k in fields)
    return await tx.fetch_one(f"insert into sessions ({cols}) values ({vals}) on conflict (stage_run_id) do nothing "
                              f"returning {_SESSION}", fields)


async def session(tx: Tx, session_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_SESSION} from sessions where id = :id{lock}", {"id": session_id})


async def session_for_application(tx: Tx, application_id: uuid.UUID, *, for_update: bool = False
                                  ) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_SESSION} from sessions where application_id = :a{lock}",
                              {"a": application_id})


async def update_session(tx: Tx, session_id: uuid.UUID, fields: dict[str, Any]) -> dict[str, Any]:
    sets = ", ".join(f"{k} = cast(:{k} as jsonb)" if k in _JSONB_SESSION else f"{k} = :{k}" for k in fields)
    params = {k: (_dump(v) if k in _JSONB_SESSION else v) for k, v in fields.items()}
    row = await tx.fetch_one(f"update sessions set {sets} where id = :id returning {_SESSION}",
                             {**params, "id": session_id})
    assert row is not None
    return row


async def expired_sessions(tx: Tx, grace_seconds: int, limit: int = 200) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select id from sessions where status = 'in_progress' and ends_at + make_interval(secs => :g) < now() "
        "order by ends_at limit :n", {"g": grace_seconds, "n": limit})


async def unscored_sessions(tx: Tx, older_than_seconds: int, limit: int = 50) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select id from sessions where status = 'submitted' and submitted_at < now() - make_interval(secs => :s) "
        "order by submitted_at limit :n", {"s": older_than_seconds, "n": limit})


# ---- turns ----------------------------------------------------------------------------------------


async def turns(tx: Tx, session_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select {_TURN} from turns where session_id = :s order by ordinal", {"s": session_id})


async def add_turn(tx: Tx, s: dict[str, Any], *, ordinal: int, speaker: str, kind: str, text: str,
                   theme_id: str | None = None, excerpts: list[int] | None = None,
                   fallback: bool = False) -> dict[str, Any]:
    row = await tx.fetch_one(
        f"insert into turns (session_id, ordinal, workspace_id, candidate_id, speaker, kind, text, mode, theme_id, "
        f"excerpts, fallback) values (:s, :o, :w, :c, :sp, :k, :t, :m, :th, cast(:e as jsonb), :f) "
        f"returning {_TURN}",
        {"s": s["id"], "o": ordinal, "w": s["workspace_id"], "c": s["candidate_id"], "sp": speaker, "k": kind,
         "t": text, "m": s["mode"], "th": theme_id, "e": _dump(excerpts or []), "f": fallback})
    assert row is not None
    return row


async def append_to_turn(tx: Tx, session_id: uuid.UUID, ordinal: int, text: str) -> None:
    await tx.execute("update turns set text = text || ' ' || :t where session_id = :s and ordinal = :o",
                     {"t": text, "s": session_id, "o": ordinal})


async def erase_for(tx: Tx, candidate_id: uuid.UUID) -> None:
    """Account deleted: the candidate's words and quotes go; the interviewer's questions and the de-identified
    score and levels stay."""
    await tx.execute("update turns set text = '' where candidate_id = :c and speaker = 'candidate'",
                     {"c": candidate_id})
    await tx.execute(
        "update sessions set result = jsonb_set(result, '{themes}', (select coalesce(jsonb_agg(t || jsonb_build_object("
        "'rationale', '', 'evidence', (select coalesce(jsonb_agg(e || jsonb_build_object('quote', '')), '[]') "
        "from jsonb_array_elements(t->'evidence') e))), '[]') from jsonb_array_elements(result->'themes') t)), "
        "device_check = null where candidate_id = :c and result is not null", {"c": candidate_id})
    await tx.execute("update sessions set device_check = null where candidate_id = :c", {"c": candidate_id})
