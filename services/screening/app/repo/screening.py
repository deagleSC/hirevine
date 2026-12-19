"""SQL for the screening schema only."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_RESUME = ("id, candidate_id, filename, size_bytes, content_type, storage_key, status, reason, kind, parser, "
           "created_at, checked_at")
_ANALYSIS = ("application_id, workspace_id, listing_id, candidate_id, resume_id, pipeline_version, status, reason, "
             "score, criteria, flags, injection_flags, redaction_counts, redacted_lines, profile, summary, language, "
             "model_id, prompt_version, created_at, scored_at")


async def add_resume(tx: Tx, *, resume_id: uuid.UUID, candidate_id: uuid.UUID, filename: str, size: int,
                     content_type: str, key: str) -> dict[str, Any]:
    row = await tx.fetch_one(
        f"insert into resumes (id, candidate_id, filename, size_bytes, content_type, storage_key) "
        f"values (:id, :c, :f, :s, :ct, :k) returning {_RESUME}",
        {"id": resume_id, "c": candidate_id, "f": filename, "s": size, "ct": content_type, "k": key})
    assert row is not None
    return row


async def resume(tx: Tx, resume_id: uuid.UUID, *, with_text: bool = False) -> dict[str, Any] | None:
    cols = _RESUME + (", lines, hidden_text" if with_text else "")
    return await tx.fetch_one(f"select {cols} from resumes where id = :id", {"id": resume_id})


async def resumes_for(tx: Tx, candidate_id: uuid.UUID, limit: int = 5) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        f"select {_RESUME} from resumes where candidate_id = :c and status = 'ready' order by created_at desc "
        f"limit :l", {"c": candidate_id, "l": limit})


async def resume_checked(tx: Tx, resume_id: uuid.UUID, *, status: str, reason: str | None, kind: str | None,
                         parser: str | None, lines: list[str] | None, hidden: list[str]) -> dict[str, Any]:
    row = await tx.fetch_one(
        f"update resumes set status = :s, reason = :r, kind = :k, parser = :p, lines = cast(:l as jsonb), "
        f"hidden_text = cast(:h as jsonb), checked_at = now() where id = :id returning {_RESUME}",
        {"id": resume_id, "s": status, "r": reason, "k": kind, "p": parser,
         "l": json.dumps(lines) if lines is not None else None, "h": json.dumps(hidden)})
    assert row is not None
    return row


async def delete_resumes_for(tx: Tx, candidate_id: uuid.UUID) -> list[str]:
    rows = await tx.fetch_all("delete from resumes where candidate_id = :c returning storage_key", {"c": candidate_id})
    return [r["storage_key"] for r in rows]


# ---- analyses -------------------------------------------------------------------------------------


async def start_analysis(tx: Tx, data: dict[str, Any], workspace_id: uuid.UUID) -> bool:
    """Create the analysis row. False when one already exists for this application."""
    row = await tx.fetch_one(
        "insert into analyses (application_id, workspace_id, listing_id, candidate_id, resume_id, pipeline_version) "
        "values (:a, :w, :l, :c, :r, :v) on conflict (application_id) do nothing returning application_id",
        {"a": data["application_id"], "w": workspace_id, "l": data["listing_id"], "c": data["candidate_id"],
         "r": data["resume_id"], "v": data["pipeline_version"]})
    return row is not None


async def finish_analysis(tx: Tx, application_id: uuid.UUID, fields: dict[str, Any]) -> None:
    jsonb = {"criteria", "injection_flags", "redaction_counts", "redacted_lines", "profile"}
    sets = ", ".join(f"{k} = cast(:{k} as jsonb)" if k in jsonb else f"{k} = :{k}" for k in fields)
    params = {k: (json.dumps(v) if k in jsonb else v) for k, v in fields.items()}
    await tx.execute(f"update analyses set {sets} where application_id = :a", {**params, "a": application_id})


async def add_chunks(tx: Tx, application_id: uuid.UUID, workspace_id: uuid.UUID, chunks: list[dict[str, Any]]) -> None:
    for c in chunks:
        await tx.execute(
            "insert into resume_chunks (application_id, workspace_id, idx, text, start_line, end_line, embedding, "
            "embedding_model) values (:a, :w, :i, :t, :s, :e, :v, :m) on conflict do nothing",
            {"a": application_id, "w": workspace_id, "i": c["idx"], "t": c["text"], "s": c["start_line"],
             "e": c["end_line"], "v": c.get("embedding"), "m": c.get("embedding_model")})


async def chunks(tx: Tx, application_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all("select idx, text, start_line, end_line, embedding, embedding_model from resume_chunks "
                              "where application_id = :a order by idx", {"a": application_id})


async def set_chunk_embeddings(tx: Tx, application_id: uuid.UUID, model: str,
                               vectors: dict[int, list[float]]) -> None:
    for idx, v in vectors.items():
        await tx.execute("update resume_chunks set embedding = :v, embedding_model = :m "
                         "where application_id = :a and idx = :i", {"v": v, "m": model, "a": application_id, "i": idx})


async def analysis(tx: Tx, application_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_ANALYSIS} from analyses where application_id = :a", {"a": application_id})


async def erase_analyses_for(tx: Tx, candidate_id: uuid.UUID) -> None:
    """Account deleted: keep the de-identified decision record (score, criteria scores, flags), drop the text."""
    await tx.execute(
        "delete from resume_chunks where application_id in "
        "(select application_id from analyses where candidate_id = :c)",
        {"c": candidate_id})
    await tx.execute(
        "update analyses set redacted_lines = '[]', profile = null, summary = '', "
        "criteria = (select coalesce(jsonb_agg(e || jsonb_build_object('quote', '', 'rationale', '')), '[]') "
        "from jsonb_array_elements(criteria) e) "
        "where candidate_id = :c", {"c": candidate_id})


# ---- analyses waiting for the AI budget ---------------------------------------------------------


async def defer_analysis(tx: Tx, application_id: uuid.UUID, workspace_id: uuid.UUID, data: dict[str, Any]) -> None:
    await tx.execute("insert into deferred_analyses (application_id, workspace_id, data) "
                     "values (:a, :w, cast(:d as jsonb)) on conflict (application_id) do nothing",
                     {"a": application_id, "w": workspace_id, "d": json.dumps(data, default=str)})


async def waiting_analyses(tx: Tx, limit: int) -> list[dict[str, Any]]:
    return await tx.fetch_all("select * from deferred_analyses where resumed_at is null "
                              "order by deferred_at limit :n", {"n": limit})


async def claim_waiting(tx: Tx, application_id: uuid.UUID) -> bool:
    row = await tx.fetch_one("update deferred_analyses set resumed_at = now() where application_id = :a "
                             "and resumed_at is null returning application_id", {"a": application_id})
    return row is not None
