"""The `exports` table: what was exported, by whom, and for a day the file."""

from __future__ import annotations

import json
import uuid
from typing import Any

from hirevine_core.db import Tx

_ROW = ("id, workspace_id, job_id, requested_by, format, options, application_ids, status, filename, content_type, "
        "created_at, expires_at, expires_at < now() as expired")


async def add(tx: Tx, fields: dict[str, Any], *, hours: int) -> dict[str, Any]:
    row = await tx.fetch_one(
        "insert into exports (id, workspace_id, job_id, requested_by, format, options, application_ids, candidate_ids, "
        "expires_at) values (:id, :workspace_id, :job_id, :requested_by, :format, cast(:options as jsonb), "
        "cast(:application_ids as uuid[]), cast(:candidate_ids as uuid[]), now() + make_interval(hours => :hours)) "
        f"returning {_ROW}", {**fields, "options": json.dumps(fields["options"]), "hours": hours})
    assert row is not None
    return row


async def get(tx: Tx, export_id: uuid.UUID, *, for_update: bool = False) -> dict[str, Any] | None:
    lock = " for update" if for_update else ""
    return await tx.fetch_one(f"select {_ROW} from exports where id = :id{lock}", {"id": export_id})


async def file(tx: Tx, export_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one("select filename, content_type, file from exports where id = :id and file is not null "
                              "and expires_at > now()", {"id": export_id})


async def finish(tx: Tx, export_id: uuid.UUID, *, filename: str, content_type: str, data: bytes) -> None:
    await tx.execute("update exports set status = 'ready', filename = :n, content_type = :t, file = :f "
                     "where id = :id", {"id": export_id, "n": filename, "t": content_type, "f": data})


async def fail(tx: Tx, export_id: uuid.UUID) -> None:
    await tx.execute("update exports set status = 'failed' where id = :id", {"id": export_id})


async def tidy(tx: Tx) -> int:
    """Cron: drop files past their day, and give up on exports that never finished."""
    await tx.execute("update exports set status = 'failed' where status = 'preparing' "
                     "and created_at < now() - interval '1 hour'")
    return len(await tx.fetch_all("update exports set file = null where file is not null and expires_at < now() "
                                  "returning id"))


async def erase_candidate(tx: Tx, user_id: uuid.UUID) -> None:
    await tx.execute("update exports set file = null, expires_at = least(expires_at, now()) where file is not null "
                     "and candidate_ids @> cast(array[:u] as uuid[])", {"u": user_id})
