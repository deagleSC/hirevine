"""Request and response bodies for the interview API."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints

Mode = Literal["voice", "typed"]


class InterviewDeviceCheck(BaseModel):
    """What the browser's device check found. Stored for the hiring team's context, never scored."""

    mic: Literal["ok", "quiet", "blocked", "missing", "skipped"] = "skipped"
    speaker: Literal["ok", "not_heard", "skipped"] = "skipped"
    network_ms: int | None = Field(None, ge=0, le=60000)
    camera: Literal["ok", "blocked", "missing", "skipped"] = "skipped"
    fullscreen: bool = False
    browser: Annotated[str, StringConstraints(max_length=120)] = ""
    voice_ok: bool = False


class InterviewStartIn(BaseModel):
    mode: Mode
    device_check: InterviewDeviceCheck | None = None


class InterviewAnswerIn(BaseModel):
    #: The ordinal of the question being answered, as the page shows it, so a retry doesn't count twice.
    question: int = Field(ge=1)
    text: Annotated[str, StringConstraints(max_length=4000)]


class InterviewTurn(BaseModel):
    ordinal: int
    speaker: Literal["interviewer", "candidate"]
    kind: str
    text: str
    at: datetime


class InterviewVoiceJoin(BaseModel):
    url: str
    token: str
    room: str
    expires_at: datetime


class InterviewWarning(BaseModel):
    category: Literal["conduct", "off_topic", "integrity"]
    #: Which one it is within its category; the interview ends at the limit.
    number: int
    detail: str
    message: str
    at: datetime


class InterviewEventIn(BaseModel):
    """The page noticed the candidate leaving the interview."""

    kind: Literal["tab_hidden", "window_blur", "fullscreen_exit"]


class InterviewSession(BaseModel):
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
    transcript: list[InterviewTurn] = []
    warnings: list[InterviewWarning] = []
    warning_limit: int
    #: The ordinal of the question waiting for an answer (typed mode sends it back with the answer).
    current_question: int | None = None
    voice: InterviewVoiceJoin | None = None


# ---- the voice agent ------------------------------------------------------------------------------


class InterviewAgentTurnIn(BaseModel):
    text: Annotated[str, StringConstraints(max_length=4000)]


class InterviewAgentEventIn(BaseModel):
    kind: Literal["candidate_joined", "candidate_left", "agent_error", "notices", "silent", "inactive"]
    detail: Annotated[str, StringConstraints(max_length=300)] = ""


class InterviewAgentReply(BaseModel):
    #: What the agent says next (empty: nothing).
    say: str
    #: The interviewer wrapped up: say `say`, then leave.
    done: bool
    #: The interview isn't running in voice any more (ended, timed out, or switched to typing): leave now.
    stop: bool
    seconds_left: int


# ---- the hiring team ------------------------------------------------------------------------------


class InterviewReportTurn(BaseModel):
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


class InterviewEvidence(BaseModel):
    answer: int
    quote: str
    line: int | None = None
    verified: bool = True


class InterviewThemeResult(BaseModel):
    id: str
    name: str
    description: str = ""
    weight: int
    level: int
    label: str
    levels: list[int] = []
    average: float | None = None  # what counts toward the score; not on reports scored before Dec 27, 2026
    rationale: str
    evidence: list[InterviewEvidence]


class InterviewPlanTheme(BaseModel):
    id: str
    name: str
    description: str = ""
    why: str = ""
    weight: int = 3
    seed_questions: list[str] = []


class InterviewReport(BaseModel):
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
    plan: list[InterviewPlanTheme]
    context_flags: list[dict[str, Any]]
    themes: list[InterviewThemeResult]
    transcript: list[InterviewReportTurn]
    injection_flags: list[dict[str, Any]]
    warnings: list[InterviewWarning]
    flags: list[str]
    model_id: str | None
    prompt_version: str | None
    scored_at: datetime | None
