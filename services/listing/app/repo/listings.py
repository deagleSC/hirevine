"""SQL for the listing schema only."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Tx

_JOB = ("id, workspace_id, created_by, title, summary, description, location, seniority, status, current_version, "
        "published_version, published_at, company, policy_flags, policy_confirmations, builder_thread_id, created_at, "
        "updated_at, hidden_at, hidden_reason, first_applied_at, closed_at, close_mode, close_cutoff_at")


async def create(tx: Tx, *, workspace_id: uuid.UUID, created_by: uuid.UUID, fields: dict[str, Any],
                 definition: dict[str, Any], schema_version: int, policy_flags: list[dict[str, Any]],
                 thread_id: uuid.UUID | None) -> dict[str, Any] | None:
    """Insert a draft and its version 1. Returns None when this builder thread already made a listing."""
    row = await tx.fetch_one(
        f"insert into jobs (workspace_id, created_by, title, summary, description, location, seniority, policy_flags, "
        f"builder_thread_id) values (:w, :u, :title, :summary, :description, :location, :seniority, "
        f"cast(:flags as jsonb), :thread) on conflict (builder_thread_id) do nothing returning {_JOB}",
        {"w": workspace_id, "u": created_by, "flags": json.dumps(policy_flags), "thread": thread_id,
         "title": fields.get("title", ""), "summary": fields.get("summary", ""),
         "description": fields.get("description", ""), "location": fields.get("location", ""),
         "seniority": fields.get("seniority")})
    if row is None:
        return None
    await add_version(tx, job_id=row["id"], workspace_id=workspace_id, version=1, parent=None,
                      schema_version=schema_version, definition=definition, source="draft", patch_id=None,
                      changes=[], created_by=created_by)
    return row


async def get(tx: Tx, job_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_JOB} from jobs where id = :id{' for update' if for_update else ''}",
                              {"id": job_id})


async def by_thread(tx: Tx, thread_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_JOB} from jobs where builder_thread_id = :t", {"t": thread_id})


async def list_for_workspace(tx: Tx, limit: int, before: tuple[datetime, uuid.UUID] | None,
                             ids: list[uuid.UUID] | None = None, offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["true"], {"limit": limit, "o": offset}
    if ids:
        where.append("id = any(:ids)")
        params["ids"] = ids
    if before:
        where.append("(created_at, id) < (:before_at, :before_id)")
        params |= {"before_at": before[0], "before_id": before[1]}
    return await tx.fetch_all(f"select {_JOB}, count(*) over () as total from jobs where {' and '.join(where)} "
                              "order by created_at desc, id desc limit :limit offset :o", params)


async def update_fields(tx: Tx, job_id: uuid.UUID, fields: dict[str, Any]) -> None:
    if not fields:
        return
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    await tx.execute(f"update jobs set {sets}, updated_at = now() where id = :id", {**fields, "id": job_id})


async def mark_applied(tx: Tx, job_id: uuid.UUID) -> None:
    await tx.execute("update jobs set first_applied_at = now() where id = :id and first_applied_at is null",
                     {"id": job_id})


async def set_confirmations(tx: Tx, job_id: uuid.UUID, confirmations: list[dict[str, Any]]) -> None:
    await tx.execute("update jobs set policy_confirmations = cast(:c as jsonb), updated_at = now() where id = :id",
                     {"c": json.dumps(confirmations, default=str), "id": job_id})


async def version(tx: Tx, job_id: uuid.UUID, version: int) -> dict[str, Any] | None:
    return await tx.fetch_one(
        "select job_id, version, parent_version, schema_version, definition, source, patch_id, changes, created_by, "
        "created_at from pipeline_versions where job_id = :j and version = :v", {"j": job_id, "v": version})


async def versions(tx: Tx, job_id: uuid.UUID, before: int | None, limit: int) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select job_id, version, parent_version, schema_version, definition, source, patch_id, changes, created_by, "
        "created_at from pipeline_versions where job_id = :j and version < coalesce(cast(:before as int), 2147483647) "
        "order by version desc limit :n", {"j": job_id, "before": before, "n": limit})


async def version_for_patch(tx: Tx, patch_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one("select job_id, version from pipeline_versions where patch_id = :p", {"p": patch_id})


async def add_version(tx: Tx, *, job_id: uuid.UUID, workspace_id: uuid.UUID, version: int, parent: int | None,
                      schema_version: int, definition: dict[str, Any], source: str, patch_id: uuid.UUID | None,
                      changes: list[str], created_by: uuid.UUID) -> None:
    await tx.execute(
        "insert into pipeline_versions (job_id, workspace_id, version, parent_version, schema_version, definition, "
        "source, patch_id, changes, created_by) values (:j, :w, :v, :p, :sv, cast(:d as jsonb), :src, :patch, "
        "cast(:changes as jsonb), :u)",
        {"j": job_id, "w": workspace_id, "v": version, "p": parent, "sv": schema_version,
         "d": json.dumps(definition), "src": source, "patch": patch_id, "changes": json.dumps(changes),
         "u": created_by})


async def mark_published(tx: Tx, job_id: uuid.UUID, company: str = "") -> dict[str, Any] | None:
    return await tx.fetch_one(
        f"update jobs set status = 'published', published_version = current_version, published_at = now(), "
        f"company = :company, updated_at = now() where id = :id and status = 'draft' returning {_JOB}",
        {"id": job_id, "company": company})


async def close(tx: Tx, job_id: uuid.UUID, mode: str, cutoff_at: datetime | None) -> dict[str, Any] | None:
    """Close a published listing, or switch a closed one from waiting to stopping now. Returns the row only if
    it changed."""
    return await tx.fetch_one(
        f"update jobs set status = 'closed', closed_at = coalesce(closed_at, now()), close_mode = :mode, "
        f"close_cutoff_at = :cutoff, updated_at = now() where id = :id and (status = 'published' or "
        f"(status = 'closed' and close_mode = 'wait' and :mode = 'stop')) returning {_JOB}",
        {"id": job_id, "mode": mode, "cutoff": cutoff_at})


# ---- public board ------------------------------------------------------------------------------


async def board(tx: Tx, *, query: str, limit: int, before: tuple[datetime, uuid.UUID] | None,
                offset: int = 0) -> list[dict[str, Any]]:
    """Published listings, newest first, optionally matching words in the title, company, location or
    summary. Every word must match somewhere."""
    where = ["status = 'published'", "hidden_at is null"]
    params: dict[str, Any] = {"limit": limit, "o": offset}
    for i, word in enumerate(query.split()[:6]):
        params[f"w{i}"] = "%" + word.replace("\\", "").replace("%", "").replace("_", "") + "%"
        where.append(f"(title ilike :w{i} or company ilike :w{i} or location ilike :w{i} or summary ilike :w{i})")
    if before:
        where.append("(published_at, id) < (:before_at, :before_id)")
        params |= {"before_at": before[0], "before_id": before[1]}
    return await tx.fetch_all(
        f"select {_JOB}, count(*) over () as total from jobs where {' and '.join(where)} "
        "order by published_at desc, id desc limit :limit offset :o",
        params)


# ---- admin -------------------------------------------------------------------------------------


async def admin_search(tx: Tx, *, query: str, status: str | None, hidden: bool | None,
                       workspace_id: uuid.UUID | None, limit: int, ids: list[uuid.UUID] | None = None,
                       before: tuple[datetime, uuid.UUID] | None = None,
                       offset: int = 0) -> list[dict[str, Any]]:
    """Each row's `sort_at` is when it was published, or created if it never was. Drafts are left out, unless one
    workspace's listings or listings by ID are asked for."""
    where, params = ["status <> 'draft'"], {"limit": limit, "o": offset, "q": f"%{query}%"}
    if query:
        where.append("(title ilike :q or company ilike :q)")
    if status:
        where.append("status = :status")
        params["status"] = status
    if hidden is not None:
        where.append("hidden_at is not null" if hidden else "hidden_at is null")
    if workspace_id or ids:
        where.remove("status <> 'draft'")
    if workspace_id:
        where.append("workspace_id = :w")
        params["w"] = workspace_id
    if ids:
        where.append("id = any(:ids)")
        params["ids"] = ids
    if before:
        where.append("(coalesce(published_at, created_at), id) < (:before_at, :before_id)")
        params |= {"before_at": before[0], "before_id": before[1]}
    return await tx.fetch_all(
        f"select {_JOB}, coalesce(published_at, created_at) as sort_at, count(*) over () as total from jobs "
        f"where {' and '.join(where) or 'true'} "
        "order by coalesce(published_at, created_at) desc, id desc limit :limit offset :o", params)


async def set_hidden(tx: Tx, job_id: uuid.UUID, reason: str | None) -> dict[str, Any] | None:
    """Hide (with a reason) or restore (reason None). Returns the row only if it changed."""
    if reason is None:
        sql = "update jobs set hidden_at = null, hidden_reason = null, updated_at = now() where id = :id " \
              "and hidden_at is not null"
    else:
        sql = "update jobs set hidden_at = now(), hidden_reason = :r, updated_at = now() where id = :id " \
              "and hidden_at is null"
    return await tx.fetch_one(f"{sql} returning {_JOB}", {"id": job_id, "r": reason})


# ---- plan stub (when PLAN_URL is empty: unit tests, or running without the plan service) ------------


async def stub_reserve(tx: Tx, job_id: uuid.UUID, workspace_id: uuid.UUID, limit: int) -> bool:
    # One workspace at a time, so two publishes racing for the last slot can't both win.
    await tx.execute("select pg_advisory_xact_lock(hashtextextended(:w, 1))", {"w": str(workspace_id)})
    mine = await tx.fetch_one("select status from plan_stub_reservations where job_id = :j", {"j": job_id})
    if mine and mine["status"] == "reserved":
        return True
    used = await tx.fetch_one(
        "select count(*) as n from plan_stub_reservations where workspace_id = :w and status = 'reserved'",
        {"w": workspace_id})
    if used and used["n"] >= limit:
        return False
    await tx.execute(
        "insert into plan_stub_reservations (job_id, workspace_id, status) values (:j, :w, 'reserved') "
        "on conflict (job_id) do update set status = 'reserved', updated_at = now()",
        {"j": job_id, "w": workspace_id})
    return True


async def stub_release(tx: Tx, job_id: uuid.UUID) -> None:
    await tx.execute("update plan_stub_reservations set status = 'released', updated_at = now() where job_id = :j",
                     {"j": job_id})
