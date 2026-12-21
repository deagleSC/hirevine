from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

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
