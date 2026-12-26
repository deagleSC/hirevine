from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from hirevine_core.pagination import CursorPage

ResumeStatus = Literal["uploading", "ready", "rejected"]
CONTENT_TYPES = ("application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")


class NewResume(BaseModel):
    """Start an upload: the browser then sends the file to `upload.url` and calls `complete`."""

    model_config = ConfigDict(extra="forbid")

    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    size_bytes: int = Field(gt=0)
    content_type: str = ""


class UploadTarget(BaseModel):
    url: str
    method: Literal["PUT", "POST"]
    headers: dict[str, str]
    expires_in: int


class Resume(BaseModel):
    id: uuid.UUID
    filename: str
    size_bytes: int
    status: ResumeStatus
    reason: str | None = Field(None, description="Why the file was refused, in words the candidate can act on")
    created_at: datetime


class ResumeList(CursorPage[Resume]):
    pass


class ResumeUpload(BaseModel):
    resume: Resume
    upload: UploadTarget


class CriterionEvidence(BaseModel):
    criterion_id: str
    name: str
    weight: int
    must_have: bool
    score: int = Field(description="0 to 4")
    rationale: str
    quote: str = Field(description="Verified text from the redacted resume; empty when there is no evidence")
    line_no: int | None
    verified: bool


class InjectionFlag(BaseModel):
    kind: str
    line_no: int | None
    excerpt: str


class Report(BaseModel):
    """Resume analysis for one application, for the manager. The resume text shown is the redacted text the
    model saw, so every quote can be found in it."""

    application_id: uuid.UUID
    status: Literal["running", "scored", "needs_review"]
    reason: str | None
    score: float | None
    criteria: list[CriterionEvidence]
    flags: list[str]
    injection_flags: list[InjectionFlag]
    redaction_counts: dict[str, int]
    redacted_lines: list[str]
    profile: dict[str, Any] | None
    summary: str
    language: str
    model_id: str | None
    prompt_version: str | None
    scored_at: datetime | None


class InternalResume(BaseModel):
    id: uuid.UUID
    candidate_id: uuid.UUID
    status: ResumeStatus
    reason: str | None


class InternalEvidence(BaseModel):
    """What the interview plan reads from resume analysis: the score per criterion with its verified quote (from
    the redacted resume), the summary and the profile. Never the raw resume."""

    application_id: uuid.UUID
    status: Literal["running", "scored", "needs_review"]
    score: float | None
    criteria: list[dict[str, Any]]
    summary: str
    profile: dict[str, Any] | None
    flags: list[str]


class ResumeSearch(BaseModel):
    queries: list[Annotated[str, StringConstraints(min_length=1, max_length=2000)]] = Field(min_length=1, max_length=8)
    k: int = Field(3, ge=1, le=8)
    #: Chunks to leave out (already discussed in the interview).
    exclude: list[int] = Field(default_factory=list, max_length=100)


class ResumeExcerpt(BaseModel):
    idx: int
    text: str
    start_line: int
    end_line: int
    score: float
    semantic: float | None
    query: int  # which query found it


class ResumeSearchResult(BaseModel):
    excerpts: list[ResumeExcerpt]
    embedding_model: str | None
