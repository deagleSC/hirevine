from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from hirevine_core.pagination import CursorPage, NumberedPage

NodeType = Literal["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
RunStatus = Literal["invited", "in_progress", "submitted", "scored", "failed", "missed", "advanced", "stopped",
                    "withdrawn"]
#: Who the candidates table shows: everyone, those waiting on the manager, those with a stage to do or being scored, or
#: those at one stage.
Show = Literal["all", "waiting", "in_progress", "resume_analysis", "take_home", "online_assessment", "ai_interview",
               "outcome"]
Sort = Literal["waiting", "resume", "newest", "oldest", "name", "notice", "ctc"]
NoticePeriod = Literal[0, 15, 30, 60, 90]
Ctc = Annotated[Decimal, Field(ge=0, le=100_000_000, max_digits=12, decimal_places=2)]


class Consent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ai_processing: Literal[True] = Field(description="The candidate agreed to AI processing of this application")
    version: str = Field(description="The version of the notice the candidate was shown")


class NewApplication(BaseModel):
    """Apply to a published listing with an uploaded resume. CTC is in lakhs per annum; a value above 1,000 is
    read as rupees and converted (product spec, edge cases)."""

    model_config = ConfigDict(extra="forbid")

    listing_id: uuid.UUID
    resume_id: uuid.UUID
    consent: Consent
    current_ctc_lpa: Ctc | None = None
    expected_ctc_lpa: Ctc | None = None
    notice_period_days: NoticePeriod | None = None
    current_city: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""
    willing_to_relocate: bool | None = None


class CandidateStage(BaseModel):
    """A stage as the candidate sees it: no scores, and a stop reads as "Under review" until release."""

    node_type: NodeType
    label: str
    state: Literal["upcoming", "action", "review", "done", "missed", "waiting", "withdrawn"]
    status_text: str
    deadline: datetime | None
    minutes: int | None = Field(None, description="How long the stage takes, when the pipeline says")


class CandidateApplication(BaseModel):
    id: uuid.UUID
    listing_id: uuid.UUID
    listing_title: str
    company: str
    status: Literal["active", "withdrawn"]
    applied_at: datetime
    current_stage: CandidateStage | None
    stages: list[CandidateStage]
    existing: bool = Field(False, description="True when the candidate had already applied: this is that application")
    outcome_released: bool = Field(False, description="The listing's outcomes are released: the decision can be read")
    reply_by: date | None = Field(None, description="The day the hiring team said to expect a decision by")


class CandidateApplicationPage(CursorPage[CandidateApplication]):
    pass


class IndiaFields(BaseModel):
    current_ctc_lpa: Decimal | None
    expected_ctc_lpa: Decimal | None
    notice_period_days: int | None
    current_city: str
    willing_to_relocate: bool | None


class StageRun(BaseModel):
    id: uuid.UUID
    node_type: NodeType
    label: str
    status: RunStatus
    score: float | None
    ai_score: float | None
    threshold: int | None
    recommendation: Literal["advance", "stop"] | None
    reason: str | None
    override_note: str | None
    overridden_at: datetime | None
    deadline: datetime | None
    decided_at: datetime | None
    scored_at: datetime | None
    created_at: datetime
    extensions: int = 0
    # The manager can still give more time (a take-home, open or missed, not extended before).
    extendable: bool = False


class BoardRow(BaseModel):
    application_id: uuid.UUID
    candidate_id: uuid.UUID
    candidate_name: str
    candidate_email: str
    status: Literal["active", "withdrawn"]
    applied_at: datetime
    pipeline_version: int
    resume_id: uuid.UUID
    resume_score: float | None
    current: StageRun | None = Field(description="The stage the candidate is at now")
    fields: IndiaFields


class Closure(BaseModel):
    """The listing is closed: whether candidates may still finish their stage, and when everything ended."""

    mode: Literal["wait", "stop"]
    cutoff_at: datetime | None
    closed_at: datetime
    settled_at: datetime | None
    open_runs: int = Field(description="Stages still under way (invited, in progress or being scored)")


class Board(BaseModel):
    listing_id: uuid.UUID
    rows: list[BoardRow]
    counts: dict[str, int] = Field(description="Rows per stage at the candidate's current stage, plus withdrawn")
    closure: Closure | None = None
    reply_by: date | None = Field(None, description="The day candidates are told to expect a decision by")


class CandidatesPage(NumberedPage[BoardRow]):
    waiting: int = Field(description="Of `total`, how many wait on the manager: who \"select all\" would pick")


class CandidatesSummary(BaseModel):
    """What the candidates page shows around the table. The counts ignore the search and the filter."""

    listing_id: uuid.UUID
    total: int
    waiting: int = Field(description="Candidates whose stage is done and who wait on an advance or a stop")
    recommended: int = Field(description="Of those waiting, how many the AI recommends advancing")
    counts: dict[str, int] = Field(description="Candidates at each stage now, plus withdrawn")
    closure: Closure | None
    reply_by: date | None = Field(description="The day candidates are told to expect a decision by")


class QueueStage(BaseModel):
    node_type: NodeType
    status: RunStatus
    score: float | None
    threshold: int | None
    recommendation: Literal["advance", "stop"] | None


class QueueRow(BaseModel):
    application_id: uuid.UUID
    candidate_name: str
    resume_score: float | None
    current: QueueStage


class CandidatesQueue(CursorPage[QueueRow]):
    """Everyone waiting on the manager, in the order to review them."""


class ReplyDate(BaseModel):
    """The day candidates are told to expect a decision by. Null takes it back."""

    model_config = ConfigDict(extra="forbid")

    reply_by: date | None


class ListingOverview(BaseModel):
    """What one listing needs from the team now. Listings nobody has applied to aren't here."""

    listing_id: uuid.UUID
    applicants: int
    waiting: int = Field(description="Candidates whose stage is done and who wait on an advance or a stop")
    recommended: int = Field(description="Of those waiting, how many the AI recommends advancing")
    waiting_since: datetime | None = Field(description="When the longest wait began")
    in_progress: int = Field(description="Candidates with a stage to do or being scored")
    to_release: int = Field(description="Candidates of a finished listing whose outcome isn't released yet")
    cutoff_at: datetime | None = Field(description="Closed with a cut-off: when candidates must finish by")
    closed_at: datetime | None


class ListingOverviews(CursorPage[ListingOverview]):
    pass


class SnapshotRow(BoardRow):
    stages: list[StageRun]


class PipelineSnapshot(BaseModel):
    listing_id: uuid.UUID
    rows: list[SnapshotRow]


class HistoryEntry(BaseModel):
    node_type: NodeType
    from_status: str | None
    to_status: str
    actor: str
    note: str | None
    at: datetime


class ApplicationDetail(BoardRow):
    listing_title: str
    stages: list[StageRun]
    history: list[HistoryEntry]
    consents: list[dict[str, str | datetime | None]]


class StageDecision(BaseModel):
    """Advance or stop candidates at their current stage. Name them, or advance everyone recommended."""

    model_config = ConfigDict(extra="forbid")

    action: Literal["advance", "stop"]
    application_ids: list[uuid.UUID] = Field(default_factory=list, max_length=200)
    all_recommended: bool = Field(False, description="Advance every candidate the AI recommends at their stage")
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)] = Field(
        description="Why; kept in the audit trail with who decided")


class Skipped(BaseModel):
    application_id: uuid.UUID
    reason: str


class StageDecisionResult(BaseModel):
    changed: list[uuid.UUID]
    skipped: list[Skipped]


class Extension(BaseModel):
    model_config = ConfigDict(extra="forbid")

    days: Annotated[int, Field(ge=1, le=14)] = Field(2, description="Days from now (or from the current deadline)")
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class Override(BaseModel):
    model_config = ConfigDict(extra="forbid")

    score: Annotated[float, Field(ge=0, le=100)]
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)] = Field(
        description="Why the score was changed; shown in the audit trail with the AI's score")
