from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Kind = Literal["mcq", "open"]
Difficulty = Literal["easy", "medium", "hard"]
CandidateStatus = Literal["preparing", "ready", "in_progress", "submitted", "missed", "closed"]
AttemptStatus = Literal["invited", "in_progress", "submitted", "graded", "needs_review", "missed", "closed"]
PoolStatus = Literal["generating", "ready", "failed", "waiting_budget", "none"]
MAX_ANSWER_CHARS = 5000


# ---- candidates -----------------------------------------------------------------------------------


class OaCandidateQuestion(BaseModel):
    """A question as the candidate sees it: never the answer key or the rubric."""

    id: uuid.UUID
    number: int
    kind: Kind
    prompt: str
    options: list[str]


class OaSavedAnswer(BaseModel):
    question_id: uuid.UUID
    choice: int | None
    text: str | None
    seq: int
    saved_at: datetime


class OaCandidateAttempt(BaseModel):
    """The candidate's assessment. `server_now` lets the browser show the server's timer; `questions` and
    `answers` come only while it is in progress. Scores are never shown to candidates here."""

    id: uuid.UUID
    application_id: uuid.UUID
    status: CandidateStatus
    time_limit_minutes: int
    question_count: int
    mcq_count: int
    open_count: int
    window_closes_at: datetime | None
    started_at: datetime | None
    deadline_at: datetime | None
    submitted_at: datetime | None
    submitted_by: Literal["candidate", "timeout"] | None
    grace_seconds: int
    server_now: datetime
    questions: list[OaCandidateQuestion] = []
    answers: list[OaSavedAnswer] = []


class OaAnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: uuid.UUID
    choice: int | None = Field(None, ge=0, le=9, description="Multiple choice: the option's index")
    text: Annotated[str, StringConstraints(max_length=MAX_ANSWER_CHARS)] | None = Field(
        None, description="Open question: the answer so far")
    seq: int = Field(ge=0, description="Counts up with each change to this answer in the browser")


class OaAnswersIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[OaAnswerIn] = Field(min_length=1, max_length=50)


class OaAnswersSaved(BaseModel):
    saved: list[uuid.UUID] = Field(description="Questions whose save was kept; a stale save is skipped")
    deadline_at: datetime
    server_now: datetime


# ---- managers -------------------------------------------------------------------------------------


class OaRubricPoint(BaseModel):
    point: str
    met: int = Field(description="0 not made, 1 partly, 2 clearly")
    quote: str = Field(description="Verified words from the answer; empty when the point wasn't made")
    verified: bool


class OaInjectionFlag(BaseModel):
    kind: str
    line_no: int | None
    excerpt: str


class OaQuestionResult(BaseModel):
    number: int
    question_id: uuid.UUID
    kind: Kind
    prompt: str
    skill: str
    difficulty: Difficulty
    answered: bool
    value: float = Field(description="0 to 1: right or wrong for multiple choice, the share of rubric points for open")
    options: list[str] = []
    answer_index: int | None = None
    choice: int | None = None
    correct: bool | None = None
    explanation: str = ""
    text: str = ""
    points: list[OaRubricPoint] = []
    feedback: str = ""
    injection_flags: list[OaInjectionFlag] = []


class OaSkillScore(BaseModel):
    skill: str
    score: float
    questions: int


class OaReport(BaseModel):
    """The online assessment of one application, for the hiring team."""

    application_id: uuid.UUID
    status: AttemptStatus
    reason: str | None
    score: float | None
    time_limit_minutes: int
    started_at: datetime | None
    deadline_at: datetime | None
    submitted_at: datetime | None
    submitted_by: Literal["candidate", "timeout"] | None
    time_used_seconds: int | None
    resumes: int = Field(description="Times the candidate reloaded or reconnected after starting")
    answered: int
    total: int
    mcq_correct: int | None = None
    mcq_total: int | None = None
    open_points: int | None = None
    open_max: int | None = None
    skills: list[OaSkillScore] = []
    results: list[OaQuestionResult] = []
    flags: list[str]
    model_id: str | None
    prompt_version: str | None
    graded_at: datetime | None


class OaPoolQuestion(BaseModel):
    id: uuid.UUID
    kind: Kind
    prompt: str
    options: list[str]
    answer_index: int | None
    explanation: str
    rubric: list[str]
    difficulty: Difficulty
    skill: str
    source: str


class OaPool(BaseModel):
    """The question pool of a listing's online assessment. Each candidate gets a draw from it."""

    listing_id: uuid.UUID
    pipeline_version: int | None
    status: PoolStatus
    reason: str | None = None
    config: dict[str, Any] = {}
    mcq_count: int = 0
    open_count: int = 0
    dropped: int = Field(0, description="Generated questions the checks removed")
    attempts: dict[str, int] = Field(default_factory=dict, description="Attempts by status")
    questions: list[OaPoolQuestion] = []
    model_id: str | None = None
    ready_at: datetime | None = None
