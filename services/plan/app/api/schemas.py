from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Grant(BaseModel):
    id: uuid.UUID
    listings: int
    source: Literal["free_plan", "admin", "invite_link", "purchase"]
    reason: str
    actor_id: uuid.UUID | None
    created_at: datetime


class CapChange(BaseModel):
    applicant_cap: int
    reason: str
    actor_id: uuid.UUID
    created_at: datetime


class ListingUsage(BaseModel):
    listing_id: uuid.UUID
    applicants: int
    cap: int
    cap_reached: bool


class PlanUsage(BaseModel):
    """What a workspace has: its plan, listings used of its quota, the applicant cap and its history."""

    workspace_id: uuid.UUID
    plan_code: str
    plan_name: str
    listings_used: int
    listings_quota: int
    applicant_cap: int
    plan_applicant_cap: int
    listings: list[ListingUsage]
    grants: list[Grant]
    cap_changes: list[CapChange]


class BudgetToday(BaseModel):
    day: date
    workspace_spent_inr: float
    workspace_limit_inr: float
    platform_spent_inr: float
    platform_limit_inr: float
    allowed: bool
    scope: str | None


class WorkspacePlan(PlanUsage):
    """The admin's view: the usage above plus today's AI budget."""

    budget: BudgetToday


class ReserveListing(BaseModel):
    job_id: uuid.UUID
    workspace_id: uuid.UUID


class Reserved(BaseModel):
    reserved: bool
    listings_used: int
    listings_quota: int


class AdmitApplicant(BaseModel):
    job_id: uuid.UUID
    workspace_id: uuid.UUID
    candidate_id: uuid.UUID


class Admitted(BaseModel):
    admitted: bool
    applicants: int
    cap: int


class BudgetCheck(BaseModel):
    allowed: bool
    scope: str | None
    resets_at: datetime


class AddGrant(BaseModel):
    workspace_id: uuid.UUID
    listings: int = Field(ge=-50, le=50)
    actor_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class Invite(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: uuid.UUID
    email: str
    listings: int
    status: Literal["open", "redeemed", "revoked", "expired"]
    reason: str
    created_by: uuid.UUID
    created_at: datetime
    expires_at: datetime
    redeemed_at: datetime | None
    workspace_id: uuid.UUID | None


class CreateInvite(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    listings: int = Field(ge=1, le=50)
    expires_in_days: int = Field(ge=1, le=90)
    actor_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class NewInvite(BaseModel):
    invite: Invite
    code: str


class InviteCode(BaseModel):
    code: str = Field(min_length=1, max_length=200)


class InviteOffer(BaseModel):
    email: str
    listings: int
    expires_at: datetime


class RedeemInvite(InviteCode):
    email: str
    user_id: uuid.UUID
    workspace_id: uuid.UUID


class Redeemed(BaseModel):
    listings: int
    listings_quota: int


class SetCap(BaseModel):
    workspace_id: uuid.UUID
    applicant_cap: int = Field(ge=1, le=100000)
    actor_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class SetBudget(BaseModel):
    workspace_id: uuid.UUID | None = None
    limit_inr: float = Field(ge=0, le=1_000_000)
    actor_id: uuid.UUID
    reason: str = Field(min_length=3, max_length=500)


class WorkspaceIds(BaseModel):
    workspace_ids: list[uuid.UUID] = Field(max_length=200)


class WorkspaceSummary(BaseModel):
    workspace_id: uuid.UUID
    listings_used: int
    listings_quota: int
    applicant_cap: int
    ai_spent_today_inr: float


class UsageRow(BaseModel):
    day: date
    workspace_id: uuid.UUID | None
    service: str
    task: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int
    cost_inr: float


class AiUsage(BaseModel):
    days: int
    rows: list[UsageRow]
    today: BudgetToday
    workspace_default_limit_inr: float
    budget_overrides: list[BudgetOverride]


class BudgetOverride(BaseModel):
    workspace_id: uuid.UUID | None
    limit_inr: float
    reason: str
    actor_id: uuid.UUID
    created_at: datetime


AiUsage.model_rebuild()
