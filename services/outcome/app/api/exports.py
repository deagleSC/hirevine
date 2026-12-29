"""Exporting candidate reports, under /v1/outcome. One report or a list of scores is ready in the same call; several
reports are prepared in the background, and a notification says when. Each file can be downloaded for a day, only by
the person who asked."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Request, Response, status

from hirevine_core import ratelimit
from hirevine_core.auth import Principal
from hirevine_core.errors import Problem

from app.api import schemas
from app.api.routes import Manager, _bus, _db, _services, _workspace
from app.domain import exports as domain
from app.repo import exports as repo

exports = APIRouter(prefix="/v1/outcome", tags=["outcome"])


def _view(row: dict[str, Any]) -> schemas.Export:
    expired = row["status"] == "ready" and row["expired"]
    return schemas.Export(id=row["id"], listing_id=row["job_id"], format=row["format"],
                          status="expired" if expired else row["status"], filename=row["filename"],
                          candidates=len(row["application_ids"]), expires_at=row["expires_at"])


@exports.post("/listings/{listing_id}/exports", response_model=schemas.Export, status_code=status.HTTP_201_CREATED,
              operation_id="outcome_export")
async def create(listing_id: uuid.UUID, body: schemas.NewExport, request: Request,
                 principal: Principal = Manager) -> schemas.Export:
    """Export the named candidates, or everyone on the listing for a CSV. Recorded in the audit log."""
    workspace_id, services, db = _workspace(principal), _services(request), _db(request)
    await ratelimit.hit(db, f"export:{principal.user_id}", ratelimit.Limit(
        60, timedelta(hours=1), "A lot of exports in the last hour. Try again a little later."))
    rows = {str(r["application_id"]): r for r in await services.snapshot(listing_id, workspace_id)}
    wanted = list(dict.fromkeys(str(a) for a in body.application_ids)) or (list(rows) if body.format == "csv" else [])
    chosen = [rows[a] for a in wanted if a in rows]
    if not chosen or len(chosen) != len(wanted):
        raise Problem(404, "not_found", "No such candidates on this listing")
    if body.format == "pdf" and len(chosen) > domain.MAX_REPORTS:
        raise Problem(422, "too_many", f"Export up to {domain.MAX_REPORTS} reports at a time, or a CSV of everyone")
    fields = {"id": uuid.uuid4(), "workspace_id": workspace_id, "job_id": listing_id, "requested_by": principal.user_id,
              "format": body.format, "options": body.model_dump(include={"evidence", "notes", "transcript",
                                                                         "hide_names"}),
              "application_ids": [uuid.UUID(str(r["application_id"])) for r in chosen],
              "candidate_ids": [uuid.UUID(str(r["candidate_id"])) for r in chosen]}
    now = body.format == "csv" or len(chosen) == 1
    file = await domain.build(services, fields) if now else None
    async with db.transaction(principal.claims()) as tx:
        await repo.add(tx, fields, hours=domain.KEEP_HOURS)
        if file is not None:
            await repo.finish(tx, fields["id"], filename=file[0], content_type=file[1], data=file[2])
        row = await repo.get(tx, fields["id"])
        assert row is not None
        await _bus(request).publish(tx, _bus(request).event(
            "candidates.exported", subject=fields["id"], workspace_id=workspace_id,
            data={"export_id": fields["id"], "listing_id": listing_id, "actor_id": principal.user_id,
                  "format": body.format, "candidates": len(chosen), "names_hidden": body.hide_names}))
    return _view(row)


@exports.get("/exports/{export_id}", response_model=schemas.Export, operation_id="outcome_export_status")
async def get(export_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Export:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await repo.get(tx, export_id)
    if row is None:
        raise Problem(404, "not_found", "No such export")
    return _view(row)


@exports.get("/exports/{export_id}/file", response_class=Response, operation_id="outcome_export_file",
             responses={200: {"content": {"application/octet-stream": {"schema": {"type": "string",
                                                                                "format": "binary"}}}}})
async def download(export_id: uuid.UUID, request: Request, principal: Principal = Manager) -> Response:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await repo.file(tx, export_id)
    if row is None:
        raise Problem(404, "expired", "This download has expired", detail="Export the reports again.")
    return Response(bytes(row["file"]), media_type=row["content_type"], headers={
        "content-disposition": f'attachment; filename="{row["filename"]}"', "cache-control": "private, no-store"})
