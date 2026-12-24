from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints

Reason = Field(min_length=3, max_length=500, description="Why: kept in the audit log")


class AdminWithReason(BaseModel):
    reason: str = Reason


# ---- users and workspaces ------------------------------------------------------------------------


class AdminUser(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: Literal["manager", "candidate", "admin"]
    status: Literal["active", "disabled"]
    created_at: datetime
    workspace_id: uuid.UUID | None
    workspace_name: str | None


class AdminPasswordReset(BaseModel):
    user: AdminUser
    token: str = Field(description="For the link to the person's own app. Shown once")
    expires_at: datetime


class AdminWorkspaceRow(BaseModel):
    id: uuid.UUID
    name: str
    created_at: datetime
    owner_id: uuid.UUID | None
    owner_email: str | None
    owner_name: str | None
    owner_status: str | None
    listings_used: int | None = None
    listings_quota: int | None = None
    applicant_cap: int | None = None
    ai_spent_today_inr: float | None = None


class AdminGrant(BaseModel):
    id: uuid.UUID
    listings: int
    source: Literal["free_plan", "admin", "invite_link", "purchase"]
    reason: str
    actor_id: uuid.UUID | None
    created_at: datetime


class AdminCapChange(BaseModel):
    applicant_cap: int
    reason: str
    actor_id: uuid.UUID
    created_at: datetime


class AdminListingUsage(BaseModel):
    listing_id: uuid.UUID
    applicants: int
    cap: int
    cap_reached: bool


class AdminBudgetToday(BaseModel):
    day: date
    workspace_spent_inr: float
    workspace_limit_inr: float
    platform_spent_inr: float
    platform_limit_inr: float
    allowed: bool
    scope: str | None


class AdminWorkspacePlan(BaseModel):
    plan_code: str
    plan_name: str
    listings_used: int
    listings_quota: int
    applicant_cap: int
    plan_applicant_cap: int
    listings: list[AdminListingUsage]
    grants: list[AdminGrant]
    cap_changes: list[AdminCapChange]
    budget: AdminBudgetToday


class AdminListing(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    company: str
    location: str
    status: Literal["draft", "published", "closed"]
    published_at: datetime | None
    created_at: datetime
    hidden: bool
    hidden_at: datetime | None
    hidden_reason: str | None


class AdminWorkspaceDetail(BaseModel):
    workspace: AdminWorkspaceRow
    plan: AdminWorkspacePlan
    listings: list[AdminListing]


class AdminAddGrant(AdminWithReason):
    listings: int = Field(ge=-50, le=50, description="Listings to add (negative to correct a mistake)")


class AdminSetCap(AdminWithReason):
    applicant_cap: int = Field(ge=1, le=100000)


class AdminSetBudget(AdminWithReason):
    limit_inr: float = Field(ge=0, le=1_000_000, description="Daily AI budget in rupees")


# ---- invite links --------------------------------------------------------------------------------


class AdminInvite(BaseModel):
    id: uuid.UUID
    email: str
    listings: int
    status: Literal["open", "redeemed", "revoked", "expired"]
    reason: str
    created_at: datetime
    expires_at: datetime
    redeemed_at: datetime | None
    workspace_id: uuid.UUID | None


class AdminCreateInvite(AdminWithReason):
    email: EmailStr
    listings: int = Field(ge=1, le=50, description="Listings added on top of the free plan's")
    expires_in_days: int = Field(default=14, ge=1, le=90)


class AdminNewInvite(BaseModel):
    invite: AdminInvite
    code: str = Field(description="For the link to the manager app. Shown once")


class InviteCode(BaseModel):
    code: str = Field(min_length=1, max_length=200)


class InviteOffer(BaseModel):
    """What an invite gives, for whoever holds its link."""

    email: str
    listings: int
    expires_at: datetime


class InviteRedeemed(BaseModel):
    listings: int
    listings_quota: int


# ---- AI usage ------------------------------------------------------------------------------------


class AdminUsageRow(BaseModel):
    day: date
    workspace_id: uuid.UUID | None
    service: str
    task: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int
    cost_inr: float


class AdminBudgetOverride(BaseModel):
    workspace_id: uuid.UUID | None
    limit_inr: float
    reason: str
    actor_id: uuid.UUID
    created_at: datetime


class AdminAiUsage(BaseModel):
    days: int
    rows: list[AdminUsageRow]
    today: AdminBudgetToday
    workspace_default_limit_inr: float
    budget_overrides: list[AdminBudgetOverride]


class AdminListingCost(BaseModel):
    listing_id: uuid.UUID | None
    workspace_id: uuid.UUID | None
    candidates: int
    calls: int
    input_tokens: int
    output_tokens: int
    ai_cost_inr: float
    by_service: dict[str, float]
    voice_minutes: float
    voice_cost_inr: float
    cost_per_candidate_inr: float | None


class AdminAiCost(BaseModel):
    """AI and voice cost per candidate, from the analytics service."""

    days: int
    ai_cost_inr: float
    voice_minutes: float
    voice_cost_inr: float
    candidates: int
    cost_per_candidate_inr: float | None
    voice_price_inr_per_minute: float
    listings: list[AdminListingCost]


# ---- jobs ----------------------------------------------------------------------------------------


class AdminFailure(BaseModel):
    id: uuid.UUID
    event_id: uuid.UUID
    consumer: str
    event_type: str
    workspace_id: uuid.UUID | None
    error: str
    attempts: int
    failed_at: datetime
    retried_at: datetime | None


class AdminServiceJobs(BaseModel):
    service: str
    reachable: bool
    failures: list[AdminFailure] = []
    outbox_unsent: int = 0
    outbox_oldest: datetime | None = None
    outbox_last_error: str | None = None


class AdminRetryResult(BaseModel):
    id: uuid.UUID
    status: Literal["resolved", "already_handled", "failed"]
    error: str | None = None


# ---- audit ---------------------------------------------------------------------------------------


class AdminAuditEntry(BaseModel):
    id: uuid.UUID
    at: datetime
    actor_kind: Literal["admin", "system"]
    actor_id: uuid.UUID | None
    actor_email: str | None
    action: str
    target_type: str
    target_id: str
    workspace_id: uuid.UUID | None
    reason: str
    detail: dict[str, Any]


class AdminAuditPage(BaseModel):
    items: list[AdminAuditEntry]
    next_cursor: str | None


class AdminOverview(BaseModel):
    ai_today: AdminBudgetToday
    open_failures: int
    outbox_unsent: int
    services_down: list[str]
    recent: list[AdminAuditEntry]


# ---- support -------------------------------------------------------------------------------------

SupportTopic = Literal["account", "listings", "application", "problem", "data", "other"]
SupportStatus = Literal["open", "answered", "resolved"]
SupportSource = Literal["manager", "candidate", "public"]
# Postgres refuses NUL in text, so the patterns do too.
SupportText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000, pattern=r"^[^\x00]+$")
]


class SupportMessageBody(BaseModel):
    message: SupportText


class SupportNewRequest(SupportMessageBody):
    topic: SupportTopic


class SupportContact(SupportNewRequest):
    """A message from the public site."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$")]
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$")
    ]


class SupportContactReceipt(BaseModel):
    reference: str


class SupportRequest(BaseModel):
    id: uuid.UUID
    reference: str
    topic: SupportTopic
    status: SupportStatus
    preview: str = Field(description="The start of the first message")
    created_at: datetime
    updated_at: datetime


class SupportMessage(BaseModel):
    id: uuid.UUID
    sender: Literal["you", "support"]
    body: str
    created_at: datetime


class SupportRequestDetail(SupportRequest):
    messages: list[SupportMessage]


class AdminSupportSummary(BaseModel):
    open: int


class AdminSupportRequest(SupportRequest):
    source: SupportSource
    user_id: uuid.UUID | None
    workspace_id: uuid.UUID | None
    name: str
    email: str
    waiting_since: datetime


class AdminSupportPage(BaseModel):
    items: list[AdminSupportRequest]
    next_cursor: str | None


class AdminSupportMessage(BaseModel):
    id: uuid.UUID
    author_kind: Literal["requester", "admin"]
    author_email: str | None = Field(description="The admin who wrote it")
    kind: Literal["message", "note"]
    body: str
    created_at: datetime


class AdminSupportDetail(BaseModel):
    request: AdminSupportRequest
    messages: list[AdminSupportMessage]
    account: AdminUser | None = Field(description="The account behind it, or the one with a visitor's address")


class AdminSupportReply(SupportMessageBody):
    resolve: bool = False


class AdminSupportSetStatus(BaseModel):
    status: Literal["open", "resolved"]
