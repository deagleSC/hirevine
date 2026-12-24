"""Take-home routes under /v1/assessment/takehomes (through the gateway). Candidates read the brief and hand
in a public GitHub repository or a document; the hiring team reads the review."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Request, Response, status

from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus
from hirevine_storage import LocalStorage, Storage, UploadRejected

from app.api import takehome_schemas as schemas
from app.config import Settings
from app.domain import takehomes as domain
from app.domain.github import GitHub
from app.repo import takehome as repo

takehome = APIRouter(prefix="/v1/assessment/takehomes", tags=["takehome"])
UPLOAD_PATH = "/v1/assessment/takehomes/uploads"

Candidate = require_role("candidate")
Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _github(request: Request) -> GitHub:
    return request.app.state.github


def _storage(request: Request) -> Storage:
    return request.app.state.storage


def _submission(t: dict[str, Any]) -> schemas.Submission | None:
    if not t["kind"] or not t["submitted_at"]:
        return None
    return schemas.Submission(kind=t["kind"], url=t["url"], repo_full_name=t["repo_full_name"],
                              commit_sha=t["commit_sha"], filename=t["filename"], size_bytes=t["size_bytes"],
                              submitted_at=t["submitted_at"])


def _rejections(t: dict[str, Any], last: int = 20) -> list[schemas.Rejection]:
    return [schemas.Rejection(**r) for r in (t["rejections"] or [])[-last:]]


def _candidate_status(t: dict[str, Any]) -> str:
    match t["status"]:
        case "invited":
            return "open"
        case "missed" | "closed":
            return t["status"]
    return "submitted"


async def _mine(tx: Tx, principal: Principal, *, takehome_id: uuid.UUID | None = None,
                application_id: uuid.UUID | None = None, lock: bool = True) -> dict[str, Any]:
    t = await (repo.get(tx, takehome_id, for_update=lock) if takehome_id is not None
               else repo.for_application(tx, application_id, for_update=lock))  # type: ignore[arg-type]
    if t is None or t["candidate_id"] != principal.user_id:
        raise Problem(404, "not_found", "No take-home for this application yet")
    return await domain.settle(tx, t) if lock else t


async def _view(tx: Tx, t: dict[str, Any], settings: Settings) -> schemas.TakeHomeCandidate:
    b = await repo.brief(tx, t["job_id"], t["pipeline_version"]) or {}
    return schemas.TakeHomeCandidate(
        id=t["id"], application_id=t["application_id"], status=_candidate_status(t),  # type: ignore[arg-type]
        brief=b.get("brief") or "",
        rubric=[schemas.RubricLine(name=r["name"], description=r.get("description", ""), weight=r.get("weight", 3))
                for r in b.get("rubric") or []],
        submission_types=list(b.get("submission_types") or ["github", "document"]),
        deadline_at=t["deadline_at"], effort_hours=b.get("effort_hours"), extended=t["extensions"] > 0,
        max_document_mb=settings.takehome_max_document_bytes // (1024 * 1024),
        max_repo_mb=settings.takehome_max_repo_mb,
        server_now=datetime.now(UTC), submission=_submission(t), rejections=_rejections(t, 5))


async def _allowed(tx: Tx, t: dict[str, Any]) -> list[str]:
    b = await repo.brief(tx, t["job_id"], t["pipeline_version"]) or {}
    return list(b.get("submission_types") or ["github", "document"])


async def _limit(request: Request, principal: Principal) -> None:
    await ratelimit.hit(_db(request), f"takehome:{principal.user_id}", ratelimit.Limit(
        _settings(request).takehome_tries_per_hour, timedelta(hours=1),
        "That's a lot of tries. Wait a while, then hand it in again."))


# ---- candidates -----------------------------------------------------------------------------------


@takehome.get("/by-application/{application_id}", response_model=schemas.TakeHomeCandidate,
              operation_id="takehome_mine")
async def mine(application_id: uuid.UUID, request: Request,
               principal: Principal = Candidate) -> schemas.TakeHomeCandidate:
    """The candidate's take-home for one application: the brief, the rubric it's reviewed against, the
    deadline, and what they've handed in or had refused."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        # Read without a lock: the review holds one while the models answer, and this page must still open.
        t = await _mine(tx, principal, application_id=application_id, lock=False)
        if not domain.is_settled(t):
            t = await _mine(tx, principal, application_id=application_id)
        return await _view(tx, t, _settings(request))


@takehome.post("/{takehome_id}/github", response_model=schemas.TakeHomeCandidate, operation_id="takehome_github")
async def hand_in_github(takehome_id: uuid.UUID, body: schemas.GithubIn, request: Request,
                         principal: Principal = Candidate) -> schemas.TakeHomeCandidate:
    """Hand in a public GitHub repository. It is checked now (public, has commits, under the size limit) and
    the default branch's current commit is pinned: pushes after this don't change what is reviewed. A refused
    link answers 422 with the reason, and the candidate can try again until the deadline."""
    await _limit(request, principal)
    s = _settings(request)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        t = await _mine(tx, principal, takehome_id=takehome_id)
        domain.check_open(t, "github", await _allowed(tx, t))
        t, problem = await domain.submit_github(tx, _bus(request), _github(request), t, body.url, s)
        view = await _view(tx, t, s)
    if problem is not None:
        raise problem
    return view


@takehome.post("/{takehome_id}/uploads", response_model=schemas.DocumentUpload, status_code=status.HTTP_201_CREATED,
               operation_id="takehome_start_upload")
async def start_upload(takehome_id: uuid.UUID, body: schemas.NewDocument, request: Request,
                       principal: Principal = Candidate) -> schemas.DocumentUpload:
    """Start a document upload (PDF, Word or Markdown, up to 10 MB): returns a short-lived URL for the file."""
    await _limit(request, principal)
    s = _settings(request)
    if body.size_bytes > s.takehome_max_document_bytes:
        raise Problem(422, "file_too_large", f"The file is larger than {s.takehome_max_document_bytes // 1048576} MB.")
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        t = await _mine(tx, principal, takehome_id=takehome_id)
        domain.check_open(t, "document", await _allowed(tx, t))
    key, content_type = domain.upload_key(t, body.filename)
    target = await _storage(request).upload_target(key, content_type, s.takehome_max_document_bytes)
    return schemas.DocumentUpload(key=key, upload=schemas.UploadTarget(
        url=target.url, method=target.method, headers=target.headers, expires_in=target.expires_in))


@takehome.put("/uploads/{token}", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
async def local_upload(token: str, request: Request) -> Response:
    """The upload URL of the local storage backend (development and tests); the signed token is the
    permission. Supabase Storage takes this role in hosted environments."""
    storage = _storage(request)
    if not isinstance(storage, LocalStorage):
        raise Problem(404, "not_found", "Not found")
    limit = _settings(request).takehome_max_document_bytes
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > limit:
            raise Problem(413, "file_too_large", f"The file is larger than {limit // 1048576} MB.")
    try:
        await storage.accept(token, bytes(data))
    except UploadRejected as exc:
        raise Problem(403, "upload_rejected", str(exc)) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@takehome.post("/{takehome_id}/document", response_model=schemas.TakeHomeCandidate, operation_id="takehome_document")
async def hand_in_document(takehome_id: uuid.UUID, body: schemas.DocumentIn, request: Request,
                           principal: Principal = Candidate) -> schemas.TakeHomeCandidate:
    """Hand in the uploaded document. It is read now; a file that is the wrong type, too large,
    password-protected or a scan answers 422 with the reason, and the candidate can try again."""
    s = _settings(request)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        t = await _mine(tx, principal, takehome_id=takehome_id)
        domain.check_open(t, "document", await _allowed(tx, t))
        t, problem = await domain.submit_document(tx, _bus(request), _storage(request), t, body.key, body.filename, s)
        view = await _view(tx, t, s)
    if problem is not None:
        raise problem
    return view


# ---- managers -------------------------------------------------------------------------------------


def _evidence_url(t: dict[str, Any], file: str, line: int) -> str | None:
    if t["kind"] != "github" or not t["repo_full_name"]:
        return None
    return f"https://github.com/{t['repo_full_name']}/blob/{t['commit_sha']}/{file}#L{line}"


@takehome.get("/reports/{application_id}", response_model=schemas.TakeHomeReport, operation_id="takehome_report")
async def report(application_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.TakeHomeReport:
    """The candidate's take-home: the hand-in (pinned commit or document), refused tries, and each rubric
    item's level with the quotes that show it, linked to the line on GitHub."""
    async with _db(request).transaction(principal.claims()) as tx:
        t = await repo.for_application(tx, application_id)
    if t is None:
        raise Problem(404, "not_found", "No take-home for this application yet")
    if t["status"] == "invited" and domain.past_deadline(t):
        t = {**t, "status": "missed"}  # the read can't write here; the cron and the candidate's next read do
    r = t["review"] or {}
    items = [schemas.ReviewItem(**{**it, "evidence": [
        schemas.EvidenceOut(**ev, url=_evidence_url(t, ev["file"], ev["line"])) for ev in it.get("evidence", [])]})
        for it in r.get("items", [])]
    return schemas.TakeHomeReport(
        application_id=t["application_id"], stage_run_id=t["stage_run_id"], status=t["status"], reason=t["reason"],
        score=float(t["score"]) if t["score"] is not None else None, deadline_at=t["deadline_at"],
        extensions=t["extensions"], extended_at=t["extended_at"], submission=_submission(t),
        rejections=_rejections(t), items=items, files_read=r.get("files_read"), skipped=r.get("skipped", {}),
        partial=bool(r.get("partial")),
        injection_flags=[schemas.InjectionFlagOut(**f) for f in r.get("injection_flags", [])],
        flags=list(t["flags"]), model_id=t["model_id"], prompt_version=t["prompt_version"],
        reviewed_at=t["reviewed_at"])
