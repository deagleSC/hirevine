"""Public routes under /v1/screening (through the gateway) and internal routes for application."""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from pathlib import PurePath

import httpx
from fastapi import APIRouter, Request, Response, status

from hirevine_ai.models import account
from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_core.errors import Problem
from hirevine_storage import LocalStorage, ObjectNotFound, Storage, UploadRejected

from app.api import schemas
from app.config import Settings
from app.domain import parse, search
from app.repo import screening as repo

log = logging.getLogger("hirevine.screening")

public = APIRouter(prefix="/v1/screening", tags=["screening"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)
UPLOAD_PATH = "/v1/screening/uploads"

Candidate = require_role("candidate")
Manager = require_role("manager")

UNREADABLE = ("We couldn't find any text in this file. It may be a scan or a picture: upload a PDF or Word file "
              "whose text you can select.")


def _db(request: Request) -> Database:
    return request.app.state.db


def _storage(request: Request) -> Storage:
    return request.app.state.storage


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _resume(row: dict) -> schemas.Resume:
    return schemas.Resume(**{k: row[k] for k in schemas.Resume.model_fields})


# ---- resumes (candidates) ------------------------------------------------------------------------


@public.post("/resumes", response_model=schemas.ResumeUpload, status_code=status.HTTP_201_CREATED,
             operation_id="screening_start_upload")
async def start_upload(body: schemas.NewResume, request: Request,
                       principal: Principal = Candidate) -> schemas.ResumeUpload:
    """Start a resume upload: returns a short-lived URL the browser sends the file to."""
    await ratelimit.hit(_db(request), f"upload:{principal.user_id}", ratelimit.Limit(
        _settings(request).uploads_per_hour, timedelta(hours=1), "That's a lot of uploads. Try again in a while."))
    suffix = PurePath(body.filename).suffix.lower()
    if suffix not in (".pdf", ".docx"):
        raise Problem(422, "unsupported_file", "Upload a PDF or Word (.docx) file")
    if body.size_bytes > _settings(request).resume_max_bytes:
        raise Problem(422, "file_too_large", "The file is larger than 10 MB")
    resume_id = uuid.uuid4()
    key = f"resumes/{principal.user_id}/{resume_id}{suffix}"
    content_type = schemas.CONTENT_TYPES[0] if suffix == ".pdf" else schemas.CONTENT_TYPES[1]
    async with _db(request).transaction(principal.claims()) as tx:
        row = await repo.add_resume(tx, resume_id=resume_id, candidate_id=principal.user_id, filename=body.filename,
                                    size=body.size_bytes, content_type=content_type, key=key)
    target = await _storage(request).upload_target(key, content_type, _settings(request).resume_max_bytes)
    return schemas.ResumeUpload(resume=_resume(row), upload=schemas.UploadTarget(
        url=target.url, method=target.method, headers=target.headers, expires_in=target.expires_in))


@public.put(UPLOAD_PATH.removeprefix("/v1/screening") + "/{token}", status_code=status.HTTP_204_NO_CONTENT,
            include_in_schema=False)
async def local_upload(token: str, request: Request) -> Response:
    """The upload URL of the local storage backend (development and tests). The signed token is the
    permission; Supabase Storage takes this role in hosted environments."""
    storage = _storage(request)
    if not isinstance(storage, LocalStorage):
        raise Problem(404, "not_found", "Not found")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > _settings(request).resume_max_bytes:
            raise Problem(413, "file_too_large", "The file is larger than 10 MB")
    try:
        await storage.accept(token, bytes(data))
    except UploadRejected as exc:
        raise Problem(403, "upload_rejected", str(exc)) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@public.post("/resumes/{resume_id}/complete", response_model=schemas.Resume, operation_id="screening_complete_upload")
async def complete_upload(resume_id: uuid.UUID, request: Request,
                          principal: Principal = Candidate) -> schemas.Resume:
    """Check the uploaded file: a PDF or DOCX with readable text, not password-protected, at most 10 MB.
    A refused file comes back with `status: rejected` and the reason."""
    db = _db(request)
    async with db.transaction(principal.claims()) as tx:
        row = await repo.resume(tx, resume_id)
    if row is None:
        raise Problem(404, "not_found", "No such upload")
    if row["status"] != "uploading":
        return _resume(row)
    try:
        data = await _storage(request).get(row["storage_key"])
    except ObjectNotFound:
        raise Problem(409, "not_uploaded", "The file hasn't arrived yet. Try the upload again.") from None
    try:
        parsed = parse.parse(data, _settings(request).resume_max_bytes)
        kind = parse.sniff(data)
        result = ("ready", None) if parsed.readable else ("rejected", UNREADABLE)
    except parse.UnsupportedFile as exc:
        parsed, kind, result = None, None, ("rejected", str(exc))
    async with db.transaction(principal.claims()) as tx:
        row = await repo.resume_checked(
            tx, resume_id, status=result[0], reason=result[1], kind=kind, parser=parsed.parser if parsed else None,
            lines=parsed.lines if parsed and result[0] == "ready" else None,
            hidden=parsed.hidden_text if parsed else [])
    return _resume(row)


@public.get("/resumes/mine", response_model=schemas.ResumeList, operation_id="screening_my_resumes")
async def my_resumes(request: Request, principal: Principal = Candidate) -> schemas.ResumeList:
    """The candidate's recent readable resumes, newest first, to reuse when applying again."""
    async with _db(request).transaction(principal.claims()) as tx:
        return schemas.ResumeList.whole([_resume(r) for r in await repo.resumes_for(tx, principal.user_id)])


# ---- reports (managers) --------------------------------------------------------------------------


@public.get("/reports/{application_id}", response_model=schemas.Report, operation_id="screening_report")
async def report(application_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Report:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await repo.analysis(tx, application_id)
    if row is None:
        raise Problem(404, "not_found", "No resume analysis for this application yet")
    return schemas.Report(**{k: row[k] for k in schemas.Report.model_fields if k not in ("score",)},
                          score=float(row["score"]) if row["score"] is not None else None)


# ---- internal ------------------------------------------------------------------------------------


@internal.get("/ai-account")
async def ai_account(caller: str = require_service("admin")) -> dict[str, float | None]:
    """What the shared model key has spent and its limit, for the admin app's Observability page."""
    try:
        return await account()
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise Problem(503, "model_provider_unavailable", "The model provider didn't answer") from None


@internal.get("/resumes/{resume_id}", response_model=schemas.InternalResume)
async def internal_resume(resume_id: uuid.UUID, candidate_id: uuid.UUID, request: Request,
                          caller: str = require_service("application")) -> schemas.InternalResume:
    """Is this the candidate's own, readable resume? Application asks before accepting an application."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        row = await repo.resume(tx, resume_id)
    if row is None or row["candidate_id"] != candidate_id:
        raise Problem(404, "not_found", "No such resume")
    return schemas.InternalResume(id=row["id"], candidate_id=row["candidate_id"], status=row["status"],
                                  reason=row["reason"])


@internal.get("/applications/{application_id}/evidence", response_model=schemas.InternalEvidence)
async def internal_evidence(application_id: uuid.UUID, request: Request,
                            caller: str = require_service("interview", "outcome")) -> schemas.InternalEvidence:
    """The resume analysis the interview plan builds on: criteria scores with their verified quotes."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        row = await repo.analysis(tx, application_id)
    if row is None:
        raise Problem(404, "not_found", "No resume analysis for this application")
    return schemas.InternalEvidence(
        application_id=row["application_id"], status=row["status"],
        score=float(row["score"]) if row["score"] is not None else None, criteria=list(row["criteria"]),
        summary=row["summary"], profile=row["profile"], flags=list(row["flags"]))


@internal.post("/applications/{application_id}/resume-search", response_model=schemas.ResumeSearchResult)
async def internal_resume_search(application_id: uuid.UUID, body: schemas.ResumeSearch, request: Request,
                                 caller: str = require_service("interview")) -> schemas.ResumeSearchResult:
    """The redacted resume chunks most relevant to each query (hybrid: embeddings and BM25), best first, without
    repeats. Chunks embedded by another model are embedded again on the way (best effort)."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        rows = await repo.chunks(tx, application_id)
    found, model = await search.rank(rows, body.queries, body.k, set(body.exclude))
    if found.backfill:
        async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
            await repo.set_chunk_embeddings(tx, application_id, model or "", found.backfill)
    return schemas.ResumeSearchResult(excerpts=[schemas.ResumeExcerpt(**e) for e in found.excerpts],
                                      embedding_model=model)
