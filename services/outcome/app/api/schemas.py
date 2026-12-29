from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from hirevine_core.pagination import NumberedPage

Decision = Literal["shortlist", "not_selected"]
MessageStatus = Literal["pending", "drafted", "template", "edited"]


class StageScore(BaseModel):
    node_type: str
    label: str
    weight: int
    status: str = Field(description="The stage run's status, or not_reached")
    score: float | None
    counted: bool = Field(description="Counts in the absolute score")


class Relative(BaseModel):
    """Where the candidate stands among candidates who completed the same steps. For the hiring team only."""

    rank: int
    pool_size: int
    percentile: int | None = Field(description="Only for pools of 10 or more")
    pool_label: str


class CandidateRow(BaseModel):
    application_id: uuid.UUID
    candidate_id: uuid.UUID
    candidate_name: str
    status: Literal["active", "withdrawn"]
    absolute: float | None
    coverage_done: int
    coverage_total: int
    relative: Relative | None
    stages: list[StageScore]
    reached_final: bool
    suggested: Decision | None
    decision: Decision | None = None
    message_status: MessageStatus | None = None
    flags: list[str] = []


class NodeWeight(BaseModel):
    node_type: str
    label: str
    weight: int


class OutcomeSummary(BaseModel):
    """How a listing's outcomes stand, for the hiring team. `live` while it is open (the scores still move), `drafting`
    once frozen while messages are written, `ready` to release, `released`, or `empty` when no one applied."""

    listing_id: uuid.UUID
    listing_title: str
    status: Literal["live", "drafting", "ready", "released", "empty"]
    frozen_at: datetime | None = None
    ready_at: datetime | None = None
    released_at: datetime | None = None
    nodes: list[NodeWeight]
    pending: int = Field(0, description="Messages still being drafted")
    counts: dict[str, int] = Field(default_factory=dict, description="Candidates per decision")


class OutcomeCandidates(NumberedPage[CandidateRow]):
    pass


class Citation(BaseModel):
    ref: str
    node_type: str
    name: str
    used_in: Literal["strengths", "gaps"]
    point: str = ""


class OutcomeEvidence(BaseModel):
    ref: str
    node_type: str
    name: str
    strength: str
    level: str
    note: str = ""
    quotes: list[str] = []


class Message(BaseModel):
    decision: Decision
    status: MessageStatus
    body: str
    ai_body: str | None
    citations: list[Citation]
    flags: list[str]
    drafted_at: datetime | None
    edited_at: datetime | None
    released_at: datetime | None
    model_id: str | None = None
    prompt_version: str | None = None


class QueueStop(BaseModel):
    application_id: uuid.UUID
    candidate_name: str


class MessageQueue(BaseModel):
    """Where a candidate is among those who get a message, in the table's order."""

    place: int
    total: int
    previous: QueueStop | None
    next: QueueStop | None


class CandidateOutcome(BaseModel):
    """One candidate's outcome for the hiring team: scores, the message and the evidence it can cite."""

    listing_id: uuid.UUID
    listing_title: str
    report_status: Literal["drafting", "ready", "released", "empty"]
    candidate: CandidateRow
    message: Message | None
    evidence: list[OutcomeEvidence]
    queue: MessageQueue | None = Field(None, description="Not there for a candidate who withdrew: they get no message")


Body = Annotated[str, StringConstraints(max_length=4000)]


class EditOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Decision | None = None
    body: Body | None = None


class Release(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm_title: Annotated[str, StringConstraints(max_length=200)] = Field(
        description="The listing's title, typed to confirm: release can't be undone")


class Released(BaseModel):
    released: int


# ---- what a candidate sees ------------------------------------------------------------------------


class CandidateStep(BaseModel):
    label: str
    reached: bool


class MyOutcome(BaseModel):
    """A candidate's released outcome: the decision and the feedback, and which steps they reached. Never a score,
    a rank or anything about other candidates."""

    application_id: uuid.UUID
    listing_title: str
    company: str
    decision: Literal["shortlisted", "not_selected"]
    message: str
    steps: list[CandidateStep]
    released_at: datetime


class DecisionsRequest(BaseModel):
    listing_ids: list[uuid.UUID] = Field(max_length=200)


class DecisionRow(BaseModel):
    listing_id: uuid.UUID
    application_id: uuid.UUID
    decision: Literal["shortlist", "not_selected"] | None
    absolute: float | None
    released: bool


class Decisions(BaseModel):
    rows: list[DecisionRow]


# ---- exports --------------------------------------------------------------------------------------


class NewExport(BaseModel):
    format: Literal["pdf", "csv"] = "pdf"
    application_ids: list[uuid.UUID] = Field(default=[], max_length=1000,
                                             description="Whom to export. Empty with a CSV: everyone on the listing")
    evidence: bool = Field(default=True, description="Each score with the evidence behind it")
    notes: bool = Field(default=True, description="The team's decision and notes")
    transcript: bool = Field(default=False, description="The whole interview, word for word")
    hide_names: bool = Field(default=False, description="Show each candidate by number, without contact details")


class Export(BaseModel):
    id: uuid.UUID
    listing_id: uuid.UUID
    format: Literal["pdf", "csv"]
    status: Literal["preparing", "ready", "failed", "expired"]
    filename: str | None
    candidates: int
    expires_at: datetime
