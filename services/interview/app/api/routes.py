"""Public routes under /v1/interview (through the gateway). Candidates take their interview (typed here; voice
through LiveKit), the voice agent reports each turn with its per-session token, and the hiring team reads the
transcript and the score with its evidence."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Header, Request

from hirevine_ai.budget import BudgetExceeded, BudgetGate
from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.api import schemas
from app.config import Settings
from app.domain import conduct, voice
from app.domain import sessions as domain
from app.domain.clients import Services
from app.repo import interview as repo

public = APIRouter(prefix="/v1/interview", tags=["interview"])

Candidate = require_role("candidate")
Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _services(request: Request) -> Services:
    return request.app.state.services


def _gate(request: Request) -> BudgetGate:
    return request.app.state.budget


# ---- candidates -----------------------------------------------------------------------------------


async def _mine(tx: Tx, principal: Principal, *, session_id: uuid.UUID | None = None,
                application_id: uuid.UUID | None = None, lock: bool = True) -> dict[str, Any]:
    if session_id is not None:
        s = await repo.session(tx, session_id, for_update=lock)
    else:
        assert application_id is not None
        s = await repo.session_for_application(tx, application_id, for_update=lock)
    if s is None or s["candidate_id"] != principal.user_id:
        raise Problem(404, "not_found", "No interview for this application yet")
    return s


async def _view(tx: Tx, s: dict[str, Any], settings: Settings,
                join: dict[str, Any] | None = None) -> schemas.InterviewSession:
    plan = await repo.plan(tx, s["stage_run_id"])
    status = s["status"]
    if status == "invited":
        status = "ready" if plan else "preparing"
    elif status in ("scored", "needs_review"):
        status = "submitted"  # the candidate sees no score here
    view = schemas.InterviewSession(
        id=s["id"], application_id=s["application_id"], title=(plan or {}).get("title", ""), status=status,
        mode=s["mode"], duration_minutes=s["duration_minutes"], themes=len((plan or {}).get("themes") or []),
        window_closes_at=s["window_closes_at"], started_at=s["started_at"], ends_at=s["ends_at"],
        submitted_at=s["submitted_at"], ended_reason=s["ended_reason"], grace_seconds=settings.grace_seconds,
        server_now=datetime.now(UTC), voice_available=settings.voice_enabled, rejoins=s["rejoins"],
        warnings=[schemas.InterviewWarning(**w) for w in s["warnings"] or []], warning_limit=conduct.WARNING_LIMIT,
        voice=schemas.InterviewVoiceJoin(**join) if join else None)
    # Just handed in: the page still shows the interviewer's closing words while they're spoken.
    closing = s["submitted_at"] is not None and datetime.now(UTC) - s["submitted_at"] < timedelta(minutes=2)
    if s["status"] == "in_progress" or closing:
        turns = await repo.turns(tx, s["id"])
        fields = schemas.InterviewTurn.model_fields
        view.transcript = [schemas.InterviewTurn(**{k: t[k] for k in fields}) for t in turns]
        last = turns[-1] if turns else None
        if s["status"] == "in_progress" and last and last["speaker"] == "interviewer" and last["kind"] != "closing":
            view.current_question = last["ordinal"]
    return view


@public.get("/sessions/by-application/{application_id}", response_model=schemas.InterviewSession,
            operation_id="interview_my_session")
async def my_session(application_id: uuid.UUID, request: Request,
                     principal: Principal = Candidate) -> schemas.InterviewSession:
    """The candidate's interview for one application. A time-out is applied here if the cron hasn't yet."""
    s = _settings(request)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        # Read without a lock: scoring holds one while the models answer, and this page must still open.
        row = await _mine(tx, principal, application_id=application_id, lock=False)
        if not domain.is_settled(row, s.grace_seconds):
            row = await _mine(tx, principal, application_id=application_id)
            row = await domain.settle(tx, _bus(request), row, s.grace_seconds)
        return await _view(tx, row, s)


@public.post("/sessions/{session_id}/start", response_model=schemas.InterviewSession,
             operation_id="interview_start")
async def start(session_id: uuid.UUID, body: schemas.InterviewStartIn, request: Request,
                principal: Principal = Candidate) -> schemas.InterviewSession:
    """Start the interview in voice or typed mode, after the device check. Calling it again rejoins the running
    interview (after a reload or a dropped connection) or switches between voice and typing; the clock never
    pauses. In voice mode the answer carries a LiveKit join token: joining the room brings the AI interviewer."""
    s = _settings(request)
    await ratelimit.hit(_db(request), f"interview-start:{principal.user_id}", ratelimit.Limit(
        s.starts_per_hour, timedelta(hours=1), "Too many starts. Wait a few minutes and try again."))
    try:
        async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
            row = await _mine(tx, principal, session_id=session_id)
            row = await domain.start(tx, _bus(request), _services(request), _gate(request), s, row, mode=body.mode,
                                     device_check=body.device_check.model_dump() if body.device_check else None)
            join = voice.join(s, row) if row["status"] == "in_progress" and row["mode"] == "voice" else None
            return await _view(tx, row, s, join)
    except BudgetExceeded as exc:
        raise exc.problem() from exc


@public.post("/sessions/{session_id}/answers", response_model=schemas.InterviewSession,
             operation_id="interview_answer")
async def answer(session_id: uuid.UUID, body: schemas.InterviewAnswerIn, request: Request,
                 principal: Principal = Candidate) -> schemas.InterviewSession:
    """A typed answer to the current question. The answer shows the interviewer's next question, or the closing
    and the handed-in interview when it wrapped up. Accepted until the end plus a short grace; after that the
    interview is handed in with what was said and this answers 409 `time_up`."""
    s = _settings(request)
    await ratelimit.hit(_db(request), f"interview-answer:{principal.user_id}", ratelimit.Limit(
        s.answers_per_minute, timedelta(minutes=1), "Answering too fast. Wait a moment and send it again."))
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        row = await _mine(tx, principal, session_id=session_id)
        row, what = await domain.answer(tx, _bus(request), _services(request), s, row, body.text,
                                        question=body.question)
        view = await _view(tx, row, s)
    if what == "closed":
        if row["submitted_by"] == "timeout":
            raise Problem(409, "time_up", "Time is up: your interview was submitted.", session_status=view.status)
        raise Problem(409, "not_in_progress", "This interview is not running.", session_status=view.status)
    return view


@public.post("/sessions/{session_id}/end", response_model=schemas.InterviewSession, operation_id="interview_end")
async def end(session_id: uuid.UUID, request: Request, principal: Principal = Candidate) -> schemas.InterviewSession:
    """End the interview now and hand it in. Ending twice is harmless."""
    s = _settings(request)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        row = await _mine(tx, principal, session_id=session_id)
        if row["status"] == "invited":
            raise Problem(409, "not_in_progress", "This interview has not started")
        row = await domain.end_early(tx, _bus(request), row, s.grace_seconds)
        return await _view(tx, row, s)


@public.post("/sessions/{session_id}/events", response_model=schemas.InterviewSession,
             operation_id="interview_report_event")
async def report_event(session_id: uuid.UUID, body: schemas.InterviewEventIn, request: Request,
                       principal: Principal = Candidate) -> schemas.InterviewSession:
    """The candidate left the interview's tab, window or full screen. Each time is a warning, said by the
    interviewer and shown to the hiring team; the third ends the interview. Ignored when it isn't running."""
    s = _settings(request)
    await ratelimit.hit(_db(request), f"interview-event:{principal.user_id}", ratelimit.Limit(
        60, timedelta(minutes=1), "Too many events. Wait a moment."))
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        row = await _mine(tx, principal, session_id=session_id)
        row = await domain.integrity(tx, _bus(request), s, row, body.kind)
        return await _view(tx, row, s)


# ---- the voice agent ------------------------------------------------------------------------------


async def _agent_session(tx: Tx, request: Request, session_id: uuid.UUID, authorization: str) -> dict[str, Any]:
    voice.verify_agent_token(_settings(request), authorization.removeprefix("Bearer ").strip(), session_id)
    s = await repo.session(tx, session_id, for_update=True)
    if s is None:
        raise Problem(404, "not_found", "No such interview")
    return s


def _reply(s: dict[str, Any], say: str, *, done: bool = False) -> schemas.InterviewAgentReply:
    left = int((s["ends_at"] - datetime.now(UTC)).total_seconds()) if s["ends_at"] else 0
    stop = s["status"] != "in_progress" or s["mode"] != "voice"
    return schemas.InterviewAgentReply(say=say, done=done, stop=stop and not done, seconds_left=max(0, left))


@public.post("/agent/sessions/{session_id}/begin", response_model=schemas.InterviewAgentReply, include_in_schema=False)
async def agent_begin(session_id: uuid.UUID, request: Request,
                      authorization: str = Header("")) -> schemas.InterviewAgentReply:
    """The voice agent joined the room: the opening, or the last question again after a rejoin."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        s = await _agent_session(tx, request, session_id, authorization)
        s, say = await domain.agent_begin(tx, _bus(request), _settings(request), s)
        return _reply(s, say)


@public.post("/agent/sessions/{session_id}/turns", response_model=schemas.InterviewAgentReply, include_in_schema=False)
async def agent_turn(session_id: uuid.UUID, body: schemas.InterviewAgentTurnIn, request: Request,
                     authorization: str = Header("")) -> schemas.InterviewAgentReply:
    """The candidate finished speaking: their transcribed words, and what the interviewer says next."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        s = await _agent_session(tx, request, session_id, authorization)
        if s["mode"] != "voice":
            return _reply(s, "")
        if not body.text.strip():
            return _reply(s, "")
        s, what = await domain.answer(tx, _bus(request), _services(request), _settings(request), s, body.text)
        if what in ("closed", "replay"):
            return _reply(s, "")
        last = (await repo.turns(tx, s["id"]))[-1]
        s, waiting = await domain.take_unspoken(tx, s)
        return _reply(s, f"{waiting} {last['text']}".strip(), done=what == "done")


@public.post("/agent/sessions/{session_id}/events", response_model=schemas.InterviewAgentReply, include_in_schema=False)
async def agent_event(session_id: uuid.UUID, body: schemas.InterviewAgentEventIn, request: Request,
                      authorization: str = Header("")) -> schemas.InterviewAgentReply:
    """The candidate joined or left the room, went quiet, or left the interview's window. The reply says what the
    agent says about it and whether it should stay."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        s = await _agent_session(tx, request, session_id, authorization)
        s, say, done = await domain.agent_event(tx, _bus(request), _settings(request), s, body.kind)
        return _reply(s, say, done=done)


# ---- the hiring team ------------------------------------------------------------------------------


@public.get("/reports/{application_id}", response_model=schemas.InterviewReport, operation_id="interview_report")
async def report(application_id: uuid.UUID, request: Request,
                 principal: Principal = Manager) -> schemas.InterviewReport:
    """The candidate's interview: each theme's level with the answers that show it, the full transcript with
    answer numbers, the plan the interviewer followed, and how the session went (mode, rejoins, disconnects)."""
    async with _db(request).transaction(principal.claims()) as tx:
        s = await repo.session_for_application(tx, application_id)
        if s is None:
            raise Problem(404, "not_found", "No AI interview for this application yet")
        plan = await repo.plan(tx, s["stage_run_id"])
        turns = await repo.turns(tx, s["id"])
    result = s["result"] or {}
    numbers = {a["ordinal"]: a["number"] for a in result.get("answers", [])}
    if not numbers:
        n = 0
        for t in domain.scored_turns(turns):
            if t["speaker"] == "candidate" and t["text"].strip():
                n += 1
                numbers[t["ordinal"]] = n
    used = None
    if s["started_at"] and s["submitted_at"]:
        used = round(min((s["submitted_at"] - s["started_at"]).total_seconds(), s["duration_minutes"] * 60) / 60, 1)
    return schemas.InterviewReport(
        application_id=s["application_id"], status=s["status"], reason=s["reason"],
        score=float(s["score"]) if s["score"] is not None else None, mode=s["mode"],
        duration_minutes=s["duration_minutes"], started_at=s["started_at"], ends_at=s["ends_at"],
        submitted_at=s["submitted_at"], submitted_by=s["submitted_by"], ended_reason=s["ended_reason"],
        minutes_used=used, rejoins=s["rejoins"], disconnects=s["disconnects"], mode_switches=s["mode_switches"],
        device_check=s["device_check"], plan_status=(plan or {}).get("status"),
        plan=[schemas.InterviewPlanTheme(**{k: t.get(k) for k in schemas.InterviewPlanTheme.model_fields if k in t})
              for t in (plan or {}).get("themes", [])],
        context_flags=list((plan or {}).get("context_flags") or []),
        themes=[schemas.InterviewThemeResult(**t) for t in result.get("themes", [])],
        transcript=[schemas.InterviewReportTurn(
            ordinal=t["ordinal"], speaker=t["speaker"], kind=t["kind"], text=t["text"], mode=t["mode"],
            theme_id=t["theme_id"], answer=numbers.get(t["ordinal"]), fallback=t["fallback"],
            grounded=bool(t["excerpts"]), at=t["at"])
            for t in turns],
        injection_flags=list(result.get("injection_flags", [])),
        warnings=[schemas.InterviewWarning(**w) for w in s["warnings"] or []],
        flags=list(s["flags"]), model_id=s["model_id"],
        prompt_version=s["prompt_version"], scored_at=s["scored_at"])
