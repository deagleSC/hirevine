from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

SubmissionKind = Literal["github", "document"]
CandidateStatus = Literal["open", "submitted", "missed", "closed"]
TakeHomeStatus = Literal["invited", "submitted", "reviewed", "needs_review", "missed", "closed"]


class RubricLine(BaseModel):
    name: str
    description: str = ""
    weight: int = 3


class Submission(BaseModel):
    kind: SubmissionKind
    url: str | None = None
    repo_full_name: str | None = None
    commit_sha: str | None = None
    filename: str | None = None
    size_bytes: int | None = None
    submitted_at: datetime


class Rejection(BaseModel):
    at: datetime
    kind: SubmissionKind
    code: str
    message: str
    url: str | None = None
    filename: str | None = None


class TakeHomeCandidate(BaseModel):
    """The candidate's take-home: the brief, how it's reviewed, the deadline and what they handed in. Scores
    are never shown to candidates here."""

    id: uuid.UUID
    application_id: uuid.UUID
    status: CandidateStatus
    brief: str
    rubric: list[RubricLine]
    submission_types: list[SubmissionKind]
    deadline_at: datetime | None
    effort_hours: int | None = Field(None, description="How long the hiring team expects it to take")
    extended: bool
    max_document_mb: int
    max_repo_mb: int
    server_now: datetime
    submission: Submission | None = None
    rejections: list[Rejection] = []


class GithubIn(BaseModel):
    url: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class NewDocument(BaseModel):
    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    size_bytes: int = Field(ge=1)


class UploadTarget(BaseModel):
    url: str
    method: Literal["PUT", "POST"]
    headers: dict[str, str]
    expires_in: int


class DocumentUpload(BaseModel):
    key: str
    upload: UploadTarget


class DocumentIn(BaseModel):
    key: Annotated[str, StringConstraints(min_length=1, max_length=300)]
    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class EvidenceOut(BaseModel):
    file: str
    line: int
    quote: str
    url: str | None = None  # the line on GitHub at the pinned commit


class ReviewItem(BaseModel):
    id: str
    name: str
    description: str = ""
    weight: int
    level: int
    label: str
    evidence: list[EvidenceOut]
    feedback: str
    levels: list[int] = []  # each independent review's level, for the curious
    average: float | None = None  # what counts toward the score; not on reviews made before Dec 27, 2026


class InjectionFlagOut(BaseModel):
    path: str
    line_no: int | None
    kind: str
    excerpt: str


class TakeHomeReport(BaseModel):
    """The hiring team's view: what was handed in (and refused), the review with quotes, and what it read."""

    application_id: uuid.UUID
    stage_run_id: uuid.UUID
    status: TakeHomeStatus
    reason: str | None
    score: float | None
    deadline_at: datetime | None
    extensions: int
    extended_at: datetime | None
    submission: Submission | None
    rejections: list[Rejection]
    items: list[ReviewItem] = []
    files_read: int | None = None
    skipped: dict[str, int] = {}
    partial: bool = False
    injection_flags: list[InjectionFlagOut] = []
    flags: list[str]
    model_id: str | None
    prompt_version: str | None
    reviewed_at: datetime | None
