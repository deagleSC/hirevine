from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from hirevine_core.pagination import CursorPage
from hirevine_pipeline import DiffEntry, Operation, PipelineDefinition, PolicyFlag
from hirevine_pipeline.policy import Fix

Seniority = Literal["intern", "junior", "mid", "senior", "lead", "principal"]
Status = Literal["draft", "published", "closed"]

Title = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Summary = Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=20000)]


class ListingFields(BaseModel):
    """Editable listing details. Omitted fields are left as they are."""

    model_config = ConfigDict(extra="forbid")

    title: Title | None = None
    summary: Summary | None = None
    description: Description | None = None
    location: Short | None = None
    seniority: Seniority | None = None


class NewListing(BaseModel):
    """A listing started from the form instead of the chat: details plus the five default steps."""

    model_config = ConfigDict(extra="forbid")

    title: Title
    description: Description = ""
    summary: Summary = ""
    location: Short = ""
    seniority: Seniority | None = None


class FlagOut(BaseModel):
    key: str
    field: str
    quote: str
    category: str
    category_label: str
    reason: str
    suggestion: str
    source: str
    fix: Fix | None = Field(None, description="An edit that clears the flag, when there is a safe one")


class Confirmation(BaseModel):
    key: str
    field: str
    quote: str
    category: str
    reason: str
    confirmed_by: uuid.UUID
    confirmed_at: datetime


class PolicyState(BaseModel):
    open: list[FlagOut]
    confirmed: list[Confirmation]


class Blocker(BaseModel):
    code: Literal["title_missing", "description_missing", "policy_flags_open", "not_draft"]
    message: str


class PipelineVersion(BaseModel):
    version: int
    parent_version: int | None
    source: Literal["draft", "chat", "form"]
    definition: PipelineDefinition
    changes: list[str]
    created_by: uuid.UUID
    created_at: datetime


class Listing(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    company: str = Field(description="The workspace name, copied when the listing is published")
    summary: str
    description: str
    location: str
    seniority: Seniority | None
    status: Status
    current_version: int
    published_version: int | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    builder_thread_id: uuid.UUID | None
    pipeline: PipelineVersion
    policy: PolicyState
    blockers: list[Blocker]
    can_publish: bool
    hidden: bool = Field(False, description="Hidden from the job board by Hirevine; takes no applications")
    hidden_reason: str | None = None
    locked: bool = Field(False, description="Candidates have applied: the details and pipeline can't change")
    closed_at: datetime | None = None
    close_mode: CloseMode | None = Field(None, description="What happened to candidates still in a stage at close")
    close_cutoff_at: datetime | None = Field(None, description="When waiting ends and the rest are stopped")


CloseMode = Literal["wait", "stop"]


class CloseListing(BaseModel):
    """Close a published listing: it stops taking applications at once. `wait` lets candidates finish the stage
    they are in until `cutoff_at` (default 3 days, at most 30); `stop` stops everyone not in a timed stage right
    now. Closing a waiting listing again with `stop` stops waiting."""

    model_config = ConfigDict(extra="forbid")

    mode: CloseMode = "wait"
    cutoff_at: datetime | None = None


class ListingSummary(BaseModel):
    id: uuid.UUID
    title: str
    location: str
    seniority: Seniority | None
    status: Status
    hidden: bool = False
    current_version: int
    published_at: datetime | None
    closed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    builder_thread_id: uuid.UUID | None


class ListingPage(CursorPage[ListingSummary]):
    pass


class VersionSummary(BaseModel):
    version: int
    parent_version: int | None
    source: Literal["draft", "chat", "form"]
    changes: list[str]
    created_by: uuid.UUID
    created_at: datetime


class VersionPage(CursorPage[VersionSummary]):
    pass


class SavePipeline(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_version: int = Field(description="The version the form was editing; a newer version is a conflict")
    definition: PipelineDefinition


class SaveResult(BaseModel):
    listing: Listing
    changed: bool
    changes: list[str]
    diff: list[DiffEntry]


class ConfirmFlag(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)] = Field(
        description="Why this is a genuine requirement of the job")


class FixFlag(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str


# ---- internal (builder) ------------------------------------------------------------------------


class InternalCreate(BaseModel):
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    thread_id: uuid.UUID
    title: Title
    summary: Summary = ""
    description: Description
    location: Short = ""
    seniority: Seniority | None = None
    definition: PipelineDefinition
    policy_flags: list[PolicyFlag] = []


class InternalPatch(BaseModel):
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    patch_id: uuid.UUID
    base_version: int
    operations: list[Operation]
    changes: list[str] = []


class InternalUndo(BaseModel):
    """Go back to the pipeline before `version`, as a new version."""

    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    version: int


class PatchResult(BaseModel):
    listing_id: uuid.UUID
    version: int
    applied: bool = Field(description="False when this patch was already applied")
    changes: list[str]
    diff: list[DiffEntry]


class InternalListing(BaseModel):
    """What the builder agent sees: the listing, its current pipeline and where it stands."""

    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    description: str
    status: Status
    current_version: int
    definition: PipelineDefinition
    can_publish: bool



# ---- public job board --------------------------------------------------------------------------


class PublicStep(BaseModel):
    """One step of the pipeline as a candidate sees it before applying."""

    type: str
    label: str
    detail: str


class PublicListingSummary(BaseModel):
    id: uuid.UUID
    title: str
    company: str
    location: str
    seniority: Seniority | None
    summary: str
    published_at: datetime


class PublicListingPage(CursorPage[PublicListingSummary]):
    pass


class PublicListing(PublicListingSummary):
    description: str
    open: bool = Field(description="False once the listing is closed: it no longer takes applications")
    steps: list[PublicStep]


# ---- internal (application, screening, notification) -------------------------------------------


class ServiceListing(BaseModel):
    """A listing as other services need it: where it stands, and the pipeline of one version."""

    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    company: str
    # The JD, for services that write from it (assessment's question pool).
    description: str = ""
    seniority: str | None = None
    status: Status
    hidden: bool = False
    current_version: int
    version: int
    definition: PipelineDefinition
    closed_at: datetime | None = None


# ---- internal (admin) -------------------------------------------------------------------------


class AdminListing(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    company: str
    location: str
    status: Status
    published_at: datetime | None
    created_at: datetime
    hidden: bool
    hidden_at: datetime | None
    hidden_reason: str | None


class Moderate(BaseModel):
    action: Literal["hide", "restore"]
    reason: str = Field(min_length=3, max_length=500)
    actor_id: uuid.UUID
