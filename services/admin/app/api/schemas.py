from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints

from hirevine_core.pagination import CursorPage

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


class AdminUserPage(CursorPage[AdminUser]):
    pass


class AdminPasswordReset(BaseModel):
    user: AdminUser
    token: str = Field(description="For the link to the person's own app. Shown once")
    expires_at: datetime


class AdminWorkspaceRow(BaseModel):
    id: uuid.UUID
    name: str
    created_at: datetime
    admin_id: uuid.UUID | None
    admin_email: str | None
    admin_name: str | None
    admin_status: str | None
    people: int
    listings_used: int | None = None
    listings_quota: int | None = None
    applicant_cap: int | None = None
    ai_spent_today_inr: float | None = None


class AdminWorkspacePage(CursorPage[AdminWorkspaceRow]):
    pass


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


class AdminListingPage(CursorPage[AdminListing]):
    pass


class AdminWorkspaceMember(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: Literal["admin", "member"]
    status: Literal["active", "disabled"]
    joined_at: datetime


class AdminWorkspaceDetail(BaseModel):
    workspace: AdminWorkspaceRow
    members: list[AdminWorkspaceMember]
    plan: AdminWorkspacePlan
    listings: list[AdminListing]


class AdminAddGrant(AdminWithReason):
    listings: int = Field(ge=-50, le=50, description="Listings to add (negative to correct a mistake)")


class AdminSetCap(AdminWithReason):
    applicant_cap: int = Field(ge=1, le=100000)


class AdminSetBudget(AdminWithReason):
    limit_inr: float = Field(ge=0, le=1_000_000, description="Daily AI budget in rupees")


# ---- invites ------------------------------------------------------------------------------------

# Postgres refuses NUL in text, so the patterns do too.
ShortText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$")
]


class AdminInvite(BaseModel):
    """An invite for a new organisation's first admin."""

    id: uuid.UUID
    email: str
    organisation: str
    listings: int
    status: Literal["open", "accepted", "cancelled", "expired"]
    created_at: datetime
    expires_at: datetime
    accepted_at: datetime | None
    workspace_id: uuid.UUID | None


class AdminInvitePage(CursorPage[AdminInvite]):
    pass


class AdminCreateInvite(AdminWithReason):
    organisation: ShortText
    email: EmailStr
    listings: int = Field(default=2, ge=1, le=50, description="How many listings it can publish in all")
    expires_in_days: int = Field(default=14, ge=1, le=90)
    enquiry_id: uuid.UUID | None = Field(default=None, description="The enquiry it answers, which becomes invited")


class AdminNewInvite(BaseModel):
    invite: AdminInvite
    code: str = Field(description="For the link to the manager app. Shown once")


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
    failed: int = Field(0, description="Jobs that failed after their retries; `/jobs/{service}/failures` lists them")
    failures: list[AdminFailure] = Field([], deprecated=True, description="The newest 200, until no app reads them")
    outbox_unsent: int = 0
    outbox_oldest: datetime | None = None
    outbox_last_error: str | None = None


class AdminFailurePage(CursorPage[AdminFailure]):
    pass


class AdminJobs(CursorPage[AdminServiceJobs]):
    pass


class AdminRetryResult(BaseModel):
    id: uuid.UUID
    status: Literal["resolved", "already_handled", "failed"]
    error: str | None = None


# ---- audit ---------------------------------------------------------------------------------------


class AdminAuditEntry(BaseModel):
    id: uuid.UUID
    at: datetime
    actor_kind: Literal["admin", "system", "manager"] = Field(description="manager: an organisation's own people")
    actor_id: uuid.UUID | None
    actor_email: str | None
    action: str
    target_type: str
    target_id: str
    workspace_id: uuid.UUID | None
    reason: str
    detail: dict[str, Any]


class AdminAuditPage(CursorPage[AdminAuditEntry]):
    pass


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
SupportText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000, pattern=r"^[^\x00]+$")
]


TypedEmail = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$")
]


class SupportMessageBody(BaseModel):
    message: SupportText


class SupportNewRequest(SupportMessageBody):
    topic: SupportTopic


class SupportContact(SupportNewRequest):
    """A message from the public site."""

    name: ShortText
    email: TypedEmail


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


class SupportRequestPage(CursorPage[SupportRequest]):
    pass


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


class AdminSupportPage(CursorPage[AdminSupportRequest]):
    pass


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


# ---- enquiries -----------------------------------------------------------------------------------

EnquiryStatus = Literal["new", "contacted", "invited", "closed"]
TeamSize = Literal["1-10", "11-50", "51-200", "201-1000", "1000+"]


class NewEnquiry(BaseModel):
    """A hiring team asking to come on board, from the public site."""

    name: ShortText
    email: TypedEmail
    company: ShortText
    team_size: TeamSize
    message: SupportText


class AdminEnquiry(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    company: str
    team_size: TeamSize
    message: str
    status: EnquiryStatus
    invite_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class AdminEnquiryPage(CursorPage[AdminEnquiry]):
    pass


class AdminEnquiryNote(BaseModel):
    id: uuid.UUID
    author_email: str | None
    body: str
    created_at: datetime


class AdminEnquiryDetail(AdminEnquiry):
    notes: list[AdminEnquiryNote]


class AdminEnquirySummary(BaseModel):
    new: int


class AdminEnquirySetStatus(BaseModel):
    status: Literal["new", "contacted", "closed"]


# ---- roadmap board -------------------------------------------------------------------------------

RoadmapStatus = Literal["later", "next", "doing", "done"]
RoadmapTrack = Literal["polish", "run", "prove", "beyond"]
CardLink = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500, pattern=r"^https://[^\s]+$")]


class AdminRoadmapEdit(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    track: RoadmapTrack
    notes: Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)] = ""
    link: CardLink | None = Field(default=None, description="The issue or pull request")


class AdminRoadmapNew(AdminRoadmapEdit):
    status: RoadmapStatus = "later"


class AdminRoadmapMove(BaseModel):
    status: RoadmapStatus
    before: uuid.UUID | None = Field(default=None, description="The card it goes above. Left out, it goes last")


class AdminRoadmapCard(BaseModel):
    id: uuid.UUID
    title: str
    track: RoadmapTrack
    status: RoadmapStatus
    notes: str
    link: str | None
    updated_at: datetime


class AdminRoadmapBoard(CursorPage[AdminRoadmapCard]):
    pass


# ---- observability -------------------------------------------------------------------------------


class AdminVendorFigure(BaseModel):
    key: str
    label: str
    unit: str
    note: str
    value: float | None
    limit: float | None
    own_limit: float | None = Field(description="The limit an admin set, when it isn't the free plan's")
    source: Literal["live", "typed", "none"]
    level: Literal["ok", "warning", "over", "unknown"] = Field(description="Warning from 80% of the limit")
    at: datetime | None
    old: bool = Field(description="Typed in more than two weeks ago, or last month for a monthly figure")
    error: str | None = Field(description="Why the last live check failed; the value is then the one before it")


class AdminVendor(BaseModel):
    key: str
    name: str
    purpose: str
    dashboard_url: str
    status_url: str
    note: str
    health: Literal["ok", "degraded", "down", "unknown"]
    health_text: str
    missing_setting: str | None = Field(description="The server setting that would make its figures live")
    figures: list[AdminVendorFigure]


class AdminDeployment(BaseModel):
    project: str
    state: Literal["live", "failed", "cancelled", "building"]
    production: bool
    at: datetime
    commit: str | None
    message: str
    url: str | None


class AdminWorkflowRun(BaseModel):
    name: str
    result: str
    at: datetime
    commit: str
    url: str


class AdminObservability(BaseModel):
    problems: list[str] = Field(description="What needs a look now, in words")
    vendors: list[AdminVendor]
    deployments: list[AdminDeployment]
    deployments_connected: bool
    deployments_error: str | None
    workflows: list[AdminWorkflowRun]
    workflows_error: str | None
    checked_at: datetime | None


class AdminServiceHealth(BaseModel):
    service: str
    state: Literal["ok", "slow", "down"]
    ms: int | None
    failures: int
    outbox_unsent: int
    outbox_oldest: datetime | None


class AdminServiceHealthList(CursorPage[AdminServiceHealth]):
    pass


class AdminSetVendorFigure(BaseModel):
    value: float | None = Field(default=None, ge=0, le=1e12)
    limit: float | None = Field(default=None, gt=0, le=1e12)


class AdminSiteTotals(BaseModel):
    visits: int
    enquiries: int
    hiring_sign_ups: int
    candidate_sign_ups: int


class AdminSiteDay(AdminSiteTotals):
    day: date


class AdminSiteCount(BaseModel):
    name: str
    n: int


class AdminSiteWeek(BaseModel):
    first: date
    last: date
    current: bool = Field(description="This week, which isn't over")
    total: AdminSiteTotals
    before: AdminSiteTotals = Field(description="The whole week before")
    days: list[AdminSiteDay]
    sources: list[AdminSiteCount]
    pages: list[AdminSiteCount]
    contact_clicks: int
    sign_in_clicks: int
    missing_setting: str | None
    error: str | None
    read_at: datetime | None
