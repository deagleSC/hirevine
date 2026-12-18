"""Request and response bodies for the interview API."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints

Mode = Literal["voice", "typed"]


class DeviceCheck(BaseModel):
    """What the browser's device check found. Stored for the hiring team's context, never scored."""

    mic: Literal["ok", "quiet", "blocked", "missing", "skipped"] = "skipped"
    speaker: Literal["ok", "not_heard", "skipped"] = "skipped"
    network_ms: int | None = Field(None, ge=0, le=60000)
    browser: Annotated[str, StringConstraints(max_length=120)] = ""
    voice_ok: bool = False


class StartIn(BaseModel):
    mode: Mode
    device_check: DeviceCheck | None = None


class AnswerIn(BaseModel):
    #: The ordinal of the question being answered, as the page shows it, so a retry doesn't count twice.
    question: int = Field(ge=1)
    text: Annotated[str, StringConstraints(max_length=4000)]


class Turn(BaseModel):
    ordinal: int
    speaker: Literal["interviewer", "candidate"]
    kind: str
    text: str
    at: datetime


class VoiceJoin(BaseModel):
    url: str
    token: str
    room: str
    expires_at: datetime


class CandidateSession(BaseModel):
    """The candidate's interview: before the start, what to expect; while it runs, the transcript, the current
    question and the server's clock; after, that it was handed in."""

    id: uuid.UUID
    application_id: uuid.UUID
    title: str
    status: Literal["preparing", "ready", "in_progress", "submitted", "missed", "closed"]
    mode: Mode | None
    duration_minutes: int
    themes: int
    window_closes_at: datetime | None
    started_at: datetime | None
    ends_at: datetime | None
    submitted_at: datetime | None
    ended_reason: str | None
    grace_seconds: int
    server_now: datetime
    voice_available: bool
    rejoins: int
    transcript: list[Turn] = []
    #: The ordinal of the question waiting for an answer (typed mode sends it back with the answer).
    current_question: int | None = None
    voice: VoiceJoin | None = None


# ---- the voice agent ------------------------------------------------------------------------------


class AgentTurnIn(BaseModel):
    text: Annotated[str, StringConstraints(max_length=4000)]


class AgentEventIn(BaseModel):
    kind: Literal["candidate_joined", "candidate_left", "agent_error"]
    detail: Annotated[str, StringConstraints(max_length=300)] = ""


class AgentReply(BaseModel):
    #: What the agent says next (empty: nothing).
    say: str
    #: The interviewer wrapped up: say `say`, then leave.
    done: bool
    #: The interview isn't running in voice any more (ended, timed out, or switched to typing): leave now.
    stop: bool
    seconds_left: int


# ---- the hiring team ------------------------------------------------------------------------------


class ReportTurn(BaseModel):
    ordinal: int
    speaker: Literal["interviewer", "candidate"]
    kind: str
    text: str
    mode: Mode | None
    theme_id: str | None
    #: The answer's number in the scoring ([A3] is 3); null for the interviewer's turns.
    answer: int | None
    fallback: bool
    grounded: bool  # the question drew on resume excerpts
    at: datetime


class Evidence(BaseModel):
    answer: int
    quote: str
    line: int | None = None
    verified: bool = True


class ThemeResult(BaseModel):
    id: str
    name: str
    description: str = ""
    weight: int
    level: int
    label: str
    levels: list[int] = []
    rationale: str
    evidence: list[Evidence]


class PlanTheme(BaseModel):
    id: str
    name: str
    description: str = ""
    why: str = ""
    weight: int = 3
    seed_questions: list[str] = []


class Report(BaseModel):
    application_id: uuid.UUID
    status: Literal["invited", "in_progress", "submitted", "scored", "needs_review", "missed", "closed"]
    reason: str | None
    score: float | None
    mode: Mode | None
    duration_minutes: int
    started_at: datetime | None
    ends_at: datetime | None
    submitted_at: datetime | None
    submitted_by: str | None
    ended_reason: str | None
    minutes_used: float | None
    rejoins: int
    disconnects: int
    mode_switches: int
    device_check: dict[str, Any] | None
    plan_status: str | None
    plan: list[PlanTheme]
    context_flags: list[dict[str, Any]]
    themes: list[ThemeResult]
    transcript: list[ReportTurn]
    injection_flags: list[dict[str, Any]]
    flags: list[str]
    model_id: str | None
    prompt_version: str | None
    scored_at: datetime | None
