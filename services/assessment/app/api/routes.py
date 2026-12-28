"""Public routes under /v1/assessment (through the gateway). Candidates take their assessment; the hiring
team reads reports and question pools."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Request

from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.api import schemas
from app.config import Settings
from app.domain import attempts as domain
from app.repo import assessment as repo

public = APIRouter(prefix="/v1/assessment", tags=["assessment"])

Candidate = require_role("candidate")
Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _f(v: Any) -> float | None:
    return float(v) if v is not None else None


# ---- candidates -----------------------------------------------------------------------------------


async def _mine(tx: Tx, principal: Principal, *, attempt_id: uuid.UUID | None = None,
                application_id: uuid.UUID | None = None, lock: bool = True) -> dict[str, Any]:
    if attempt_id is not None:
        a = await repo.attempt(tx, attempt_id, for_update=lock)
    else:
        assert application_id is not None
        a = await repo.attempt_for_application(tx, application_id, for_update=lock)
    if a is None or a["candidate_id"] != principal.user_id:
        raise Problem(404, "not_found", "No assessment for this application yet")
    return a


def _candidate_status(a: dict[str, Any]) -> str:
    match a["status"]:
        case "invited":
            return "ready" if a["question_ids"] else "preparing"
        case "in_progress" | "missed" | "closed":
            return a["status"]
    return "submitted"  # graded and needs_review look the same to the candidate


async def _view(tx: Tx, a: dict[str, Any], grace: int) -> schemas.OaCandidateAttempt:
    questions = await repo.questions_by_id(tx, list(a["question_ids"]))
    mcq = sum(1 for q in questions if q["kind"] == "mcq")
    view = schemas.OaCandidateAttempt(
        id=a["id"], application_id=a["application_id"], status=_candidate_status(a),  # type: ignore[arg-type]
        time_limit_minutes=a["time_limit_minutes"], question_count=len(questions), mcq_count=mcq,
        open_count=len(questions) - mcq, window_closes_at=a["window_closes_at"], started_at=a["started_at"],
        deadline_at=a["deadline_at"], submitted_at=a["submitted_at"], submitted_by=a["submitted_by"],
        grace_seconds=grace, server_now=datetime.now(UTC))
    if a["status"] == "in_progress":
        view.questions = [schemas.OaCandidateQuestion(id=q["id"], number=i, kind=q["kind"], prompt=q["prompt"],
                                                    options=list(q["options"]))
                          for i, q in enumerate(questions, start=1)]
        view.answers = [schemas.OaSavedAnswer(**r) for r in await repo.answers(tx, a["id"])]
    return view


@public.get("/attempts/by-application/{application_id}", response_model=schemas.OaCandidateAttempt,
            operation_id="assessment_my_attempt")
async def my_attempt(application_id: uuid.UUID, request: Request,
                     principal: Principal = Candidate) -> schemas.OaCandidateAttempt:
    """The candidate's assessment for one application: before the start, the rules; while it runs, the
    questions, the saved answers and the server's clock. A time-out is applied here if the cron hasn't yet."""
    grace = _settings(request).grace_seconds
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        # Read without a lock: grading holds one while the models answer, and this page must still open.
        a = await _mine(tx, principal, application_id=application_id, lock=False)
        if not domain.is_settled(a, grace):
            a = await _mine(tx, principal, application_id=application_id)
            a = await domain.settle(tx, _bus(request), a, grace)
        return await _view(tx, a, grace)


@public.post("/attempts/{attempt_id}/start", response_model=schemas.OaCandidateAttempt,
             operation_id="assessment_start")
async def start(attempt_id: uuid.UUID, request: Request,
                principal: Principal = Candidate) -> schemas.OaCandidateAttempt:
    """Start the timer. Calling it again (after a reload or a lost connection) resumes the same attempt with
    the time that is left; the timer never pauses."""
    grace = _settings(request).grace_seconds
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        a = await _mine(tx, principal, attempt_id=attempt_id)
        if a["status"] == "invited" and domain.window_closed(a):
            a = await repo.update_attempt(tx, a["id"], {"status": "missed"})
        else:
            a = await domain.start(tx, _bus(request), a, grace)
        return await _view(tx, a, grace)


@public.put("/attempts/{attempt_id}/answers", response_model=schemas.OaAnswersSaved, operation_id="assessment_save")
async def save(attempt_id: uuid.UUID, body: schemas.OaAnswersIn, request: Request,
               principal: Principal = Candidate) -> schemas.OaAnswersSaved:
    """Autosave one or more answers. Accepted until the deadline plus a few seconds of grace; after that the
    attempt is submitted with what was saved and this answers 409 `time_up`."""
    s = _settings(request)
    await ratelimit.hit(_db(request), f"oa-save:{principal.user_id}", ratelimit.Limit(
        s.saves_per_minute, timedelta(minutes=1), "Saving too often. Your answers are kept; try again in a minute."))
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        a = await _mine(tx, principal, attempt_id=attempt_id)
        questions = await repo.questions_by_id(tx, list(a["question_ids"]))
        a, kept = await domain.save(tx, _bus(request), a, [i.model_dump() for i in body.answers], s.grace_seconds,
                                    questions)
    if kept is None:
        raise domain.closed_problem(a)
    return schemas.OaAnswersSaved(saved=[uuid.UUID(k) for k in kept], deadline_at=a["deadline_at"],
                                server_now=datetime.now(UTC))


@public.post("/attempts/{attempt_id}/submit", response_model=schemas.OaCandidateAttempt,
             operation_id="assessment_submit")
async def submit(attempt_id: uuid.UUID, request: Request,
                 principal: Principal = Candidate) -> schemas.OaCandidateAttempt:
    """Hand in the assessment now. Submitting twice is harmless."""
    grace = _settings(request).grace_seconds
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        a = await domain.settle(tx, _bus(request), await _mine(tx, principal, attempt_id=attempt_id), grace)
        if a["status"] == "in_progress":
            a = await domain.submit(tx, _bus(request), a, by="candidate")
        elif a["status"] in ("invited", "missed", "closed"):
            raise Problem(409, "not_in_progress", "This assessment has not started")
        return await _view(tx, a, grace)


# ---- managers -------------------------------------------------------------------------------------


@public.get("/reports/{application_id}", response_model=schemas.OaReport, operation_id="assessment_report")
async def report(application_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.OaReport:
    """The candidate's online assessment: score, each question with the answer, and for open answers the
    rubric points with the words that made them."""
    async with _db(request).transaction(principal.claims()) as tx:
        a = await repo.attempt_for_application(tx, application_id)
        if a is None:
            raise Problem(404, "not_found", "No online assessment for this application yet")
        saved = await repo.answers(tx, a["id"])
        answered = sum(1 for r in saved if r["choice"] is not None or (r["text"] or "").strip())
    g = a["grade"] or {}
    used = None
    if a["started_at"] and a["submitted_at"]:
        used = min(int((a["submitted_at"] - a["started_at"]).total_seconds()), a["time_limit_minutes"] * 60)
    return schemas.OaReport(
        application_id=a["application_id"], status=a["status"], reason=a["reason"], score=_f(a["score"]),
        time_limit_minutes=a["time_limit_minutes"], started_at=a["started_at"], deadline_at=a["deadline_at"],
        submitted_at=a["submitted_at"], submitted_by=a["submitted_by"], time_used_seconds=used, resumes=a["resumes"],
        answered=g.get("answered", answered), total=g.get("total", len(a["question_ids"])),
        mcq_correct=g.get("mcq_correct"), mcq_total=g.get("mcq_total"), open_points=g.get("open_points"),
        open_max=g.get("open_max"), skills=g.get("skills", []), results=g.get("results", []), flags=list(a["flags"]),
        model_id=a["model_id"], prompt_version=a["prompt_version"], graded_at=a["graded_at"])


@public.get("/listings/{listing_id}/pool", response_model=schemas.OaPool, operation_id="assessment_pool")
async def pool(listing_id: uuid.UUID, request: Request, version: int | None = None,
               principal: Principal = Manager) -> schemas.OaPool:
    """The question pool for a version of the listing (default: the newest one generated), with answer keys
    and rubrics, and how many candidates are at each point of the assessment."""
    async with _db(request).transaction(principal.claims()) as tx:
        p = await (repo.pool(tx, listing_id, version) if version else repo.latest_pool(tx, listing_id))
        if p is None:
            return schemas.OaPool(listing_id=listing_id, pipeline_version=version, status="none")
        questions = await repo.pool_questions(tx, listing_id, p["pipeline_version"])
        stats = await repo.attempt_stats(tx, listing_id)
    return schemas.OaPool(
        listing_id=listing_id, pipeline_version=p["pipeline_version"], status=p["status"], reason=p["reason"],
        config=p["config"], mcq_count=sum(1 for q in questions if q["kind"] == "mcq"),
        open_count=sum(1 for q in questions if q["kind"] == "open"), dropped=len(p["dropped"]), attempts=stats,
        questions=[schemas.OaPoolQuestion(**{k: q[k] for k in schemas.OaPoolQuestion.model_fields}) for q in questions],
        model_id=p["model_id"], ready_at=p["ready_at"])
