from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class ScoreBin(BaseModel):
    start: int
    end: int
    count: int


class DayCount(BaseModel):
    day: str
    count: int


class FunnelStep(BaseModel):
    key: str
    label: str
    count: int


class NodeStats(BaseModel):
    node_type: str
    label: str
    threshold: int
    reached: int
    completed: int
    completion_rate: float | None
    drop_off_rate: float | None
    timed_out: int
    needs_review: int
    scored: int
    median_score: float | None
    at_or_above_threshold: int
    histogram: list[ScoreBin]
    advanced: int
    stopped: int
    pass_rate: float | None
    median_hours_to_complete: float | None
    median_hours_in_node: float | None
    team_decisions: int
    agreed: int
    agreement_rate: float | None
    # Pass rate under half the other nodes' combined pass rate (5 or more decisions each): worth a review.
    uneven: bool


class AiAgreement(BaseModel):
    team_decisions: int
    agreed: int
    rate: float | None


class AnalyticsOutcome(BaseModel):
    candidates: int
    shortlisted: int
    not_selected: int
    released: bool
    median_absolute: float | None
    histogram: list[ScoreBin]


class AnalyticsListingTimes(BaseModel):
    published_at: datetime | None = None
    closed_at: datetime | None = None
    settled_at: datetime | None = None
    ready_at: datetime | None = None
    released_at: datetime | None = None


class ListingAnalytics(BaseModel):
    """One listing's analytics: the funnel, each node's completion, time, scores and pass rate, AI agreement,
    frozen outcomes once closed, and applications per day."""

    listing_id: uuid.UUID
    times: AnalyticsListingTimes
    applicants: int
    withdrawn: int
    released: int
    nodes: list[NodeStats]
    funnel: list[FunnelStep]
    outcome: AnalyticsOutcome | None
    agreement: AiAgreement
    applications_per_day: list[DayCount]


class AnalyticsListingRow(BaseModel):
    listing_id: uuid.UUID
    times: AnalyticsListingTimes
    applicants: int
    withdrawn: int
    in_pipeline: int
    furthest_node: str | None
    furthest_node_reached: int
    completion_rate: float | None
    agreement_rate: float | None
    shortlisted: int | None


class Overview(BaseModel):
    """Every listing in the workspace: totals, applications per day over `days`, the funnel across listings (nodes
    in the usual order) and one row per listing."""

    days: int
    listings: int
    live: int
    applicants: int
    applicants_in_period: int
    in_pipeline: int
    released: int
    median_days_to_release: float | None
    agreement: AiAgreement
    funnel: list[FunnelStep]
    applications_per_day: list[DayCount]
    rows: list[AnalyticsListingRow]


class ListingCost(BaseModel):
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


class AiCost(BaseModel):
    """AI and voice cost per candidate (platform staff, through the admin service)."""

    days: int
    ai_cost_inr: float
    voice_minutes: float
    voice_cost_inr: float
    candidates: int
    cost_per_candidate_inr: float | None
    voice_price_inr_per_minute: float
    listings: list[ListingCost]
