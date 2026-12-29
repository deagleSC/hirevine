"""The event catalog: each event type, its version and the schema of its `data`.

Only IDs and small values go in `data`, never personal data. A breaking change is a new event type.
Each phase adds the events it needs: Phase 0 the identity events and the platform test event, Phase 1
the pipeline and publish events, Phase 2 the application and stage events, Phase 3 the plan, budget and
moderation events, Phase 4 the started and submitted stage events of the online assessment, Phase 5 the
extension event. Phase 6 adds the AI interview as a producer of the stage events (no new types). Phase 7 adds
closing a listing, settling its applications and the outcome service's drafting and release events. Phase 8 adds
the analytics service as a consumer of the hiring events (no new types), the AI recommendation on stage decisions
and the interview mode on stage.started, both optional so older events still validate. Phase 9 adds the reply to a
support request. The road to the MVP adds the change to an organisation's people.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict


class _Data(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class WorkspaceCreatedV1(_Data):
    workspace_id: uuid.UUID
    owner_id: uuid.UUID
    #: What the invite allows in all, and the Hirevine admin who set it. Without them, the free plan's listings.
    listings: int | None = None
    granted_by: uuid.UUID | None = None


class OrganisationChangedV1(_Data):
    """Something an organisation's admin did, or someone joining it. IDs only: the audit log looks up the rest."""

    action: Literal["invited", "invite_cancelled", "joined", "role_changed", "removed", "password_link", "renamed"]
    actor_id: uuid.UUID
    target_type: Literal["user", "invite", "workspace"]
    target_id: uuid.UUID
    role: Literal["admin", "member"] | None = None


class UserDeletedV1(_Data):
    user_id: uuid.UUID


class PlatformPingedV1(_Data):
    """Test event that proves delivery: outbox → Inngest → consumer, exactly once."""

    ping_id: uuid.UUID


class PipelinePatchApprovedV1(_Data):
    """The manager approved a pipeline change proposed in the builder chat. Listing fetches the patch
    from builder's internal API and applies it, once (a no-op when the builder already applied it)."""

    listing_id: uuid.UUID
    patch_id: uuid.UUID
    base_version: int


class PipelineVersionedV1(_Data):
    listing_id: uuid.UUID
    version: int
    parent_version: int | None
    source: str


class ListingPublishedV1(_Data):
    listing_id: uuid.UUID
    version: int


class ApplicationSubmittedV1(_Data):
    """A candidate applied. Screening analyses the resume; notification tells the manager and the candidate."""

    application_id: uuid.UUID
    listing_id: uuid.UUID
    candidate_id: uuid.UUID
    resume_id: uuid.UUID
    pipeline_version: int


class ApplicationWithdrawnV1(_Data):
    application_id: uuid.UUID
    listing_id: uuid.UUID
    candidate_id: uuid.UUID


NodeTypeName = Literal["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]


class StageInvitedV1(_Data):
    """A candidate was invited to a node: the node's service prepares it and the candidate is told."""

    stage_run_id: uuid.UUID
    application_id: uuid.UUID
    listing_id: uuid.UUID
    candidate_id: uuid.UUID
    node_type: NodeTypeName
    deadline: datetime | None = None
    # The pipeline version the candidate applied under, so the node's service prepares the right settings.
    pipeline_version: int | None = None


class StageStartedV1(_Data):
    """The candidate started a timed node (online assessment, AI interview). Application moves the
    stage run to in_progress."""

    stage_run_id: uuid.UUID
    application_id: uuid.UUID
    listing_id: uuid.UUID
    node_type: NodeTypeName
    deadline_at: datetime | None = None
    # AI interview only: voice or typed, so analytics can count voice minutes.
    mode: Literal["voice", "typed"] | None = None


class StageSubmittedV1(_Data):
    """A candidate finished a node (`by` candidate), or its time ran out and what was saved was handed in
    (`by` timeout). The producing service starts scoring; application moves the stage run to submitted."""

    stage_run_id: uuid.UUID
    application_id: uuid.UUID
    listing_id: uuid.UUID
    node_type: NodeTypeName
    by: Literal["candidate", "timeout"]


class StageScoredV1(_Data):
    """A node's score and evidence are ready (`status` scored), or the node could not be scored and needs a
    person (`status` needs_review, with a reason such as unreadable or model_failed). One schema for every
    node type; each node service publishes it only for its own nodes."""

    stage_run_id: uuid.UUID | None = None
    application_id: uuid.UUID
    listing_id: uuid.UUID
    node_type: NodeTypeName
    status: Literal["scored", "needs_review"]
    score: float | None = None
    reason: str | None = None


class StageDecidedV1(_Data):
    """The manager (or auto-advance) moved a candidate on, or stopped them, at a node."""

    stage_run_id: uuid.UUID
    application_id: uuid.UUID
    listing_id: uuid.UUID
    candidate_id: uuid.UUID
    node_type: NodeTypeName
    by: Literal["manager", "auto"]
    # What the AI recommended for this run when it was decided (from the threshold), so analytics can measure how
    # often the team agrees. None when the run was never scored.
    recommendation: Literal["advance", "stop"] | None = None


class StageExtendedV1(_Data):
    """The manager gave a candidate more time on a take-home (once per candidate). A missed stage opens again
    with the new deadline; the node's service and the candidate hear about it."""

    stage_run_id: uuid.UUID
    application_id: uuid.UUID
    listing_id: uuid.UUID
    candidate_id: uuid.UUID
    node_type: NodeTypeName
    deadline: datetime


class ListingClosedV1(_Data):
    """The manager closed a listing. `wait`: candidates finish the stage they are in until `cutoff_at`, then the
    rest are stopped. `stop`: everyone not in a timed stage right now is stopped at once. Sent again with `stop`
    when the manager stops waiting."""

    listing_id: uuid.UUID
    mode: Literal["wait", "stop"]
    cutoff_at: datetime | None = None


class ApplicationsSettledV1(_Data):
    """Every stage run of a closed listing has ended (scored, failed, missed, stopped or withdrawn), so outcomes
    can be computed and frozen. Once per listing."""

    listing_id: uuid.UUID
    applications: int


class OutcomeDraftsRequestedV1(_Data):
    """Outcome messages for a listing are waiting to be drafted. Outcome drafts a batch and asks again while any
    are left, so no single run is long."""

    listing_id: uuid.UUID


class OutcomeReadyV1(_Data):
    """Every outcome message of a closed listing is drafted: the manager can review, edit and release them."""

    listing_id: uuid.UUID
    candidates: int


class OutcomeRecipient(_Data):
    application_id: uuid.UUID
    candidate_id: uuid.UUID


class OutcomeReleasedV1(_Data):
    """The manager released a listing's outcomes: every candidate can read their decision and feedback from now
    on, all at once (ADR 0004). Carries IDs only, never decisions or scores."""

    listing_id: uuid.UUID
    recipients: tuple[OutcomeRecipient, ...]


class ListingModeratedV1(_Data):
    """An admin hid a listing from the job board (it stops taking applications), or restored it."""

    listing_id: uuid.UUID
    action: Literal["hide", "restore"]


class QuotaGrantedV1(_Data):
    """Listings were added to a workspace's quota (a row in the grants history)."""

    grant_id: uuid.UUID
    listings: int
    source: Literal["free_plan", "admin", "invite_link", "purchase"]


class ListingCapReachedV1(_Data):
    """A listing admitted its last applicant under the cap and stopped taking applications."""

    listing_id: uuid.UUID
    applicants: int
    cap: int


class AiUsageItem(_Data):
    task: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int


class AiUsageRecordedV1(_Data):
    """Model calls one piece of AI work made (one graph run). Plan prices them and counts them against the
    day's budgets. Model ids and token counts only, never prompts or outputs."""

    service: str
    items: tuple[AiUsageItem, ...]


class BudgetExceededV1(_Data):
    """A daily AI budget ran out (once per scope per day, IST): new AI work waits until the next day."""

    scope: Literal["workspace", "platform"]
    day: date
    spent_inr: float
    limit_inr: float


class SupportRepliedV1(_Data):
    """An admin answered a support request from someone signed in. The reply itself stays in the admin service."""

    request_id: uuid.UUID
    user_id: uuid.UUID


class CandidatesExportedV1(_Data):
    """Someone on the hiring team exported candidate reports. For the audit log, and it starts the slow ones."""

    export_id: uuid.UUID
    listing_id: uuid.UUID
    actor_id: uuid.UUID
    format: Literal["pdf", "csv"]
    candidates: int
    names_hidden: bool


class ExportReadyV1(_Data):
    export_id: uuid.UUID
    listing_id: uuid.UUID
    user_id: uuid.UUID
    candidates: int


class SupportReceivedV1(_Data):
    """Someone sent a support request, or wrote again on one. What they wrote stays in the admin service."""

    request_id: uuid.UUID


@dataclass(frozen=True)
class EventSpec:
    type: str
    version: int
    data: type[_Data]
    producer: str
    consumers: tuple[str, ...]
    meaning: str


CATALOG: dict[str, EventSpec] = {
    s.type: s
    for s in (
        EventSpec("workspace.created", 1, WorkspaceCreatedV1, "identity", ("plan",),
                  "A new workspace exists, and plan adds its listings"),
        EventSpec("organisation.changed", 1, OrganisationChangedV1, "identity", ("admin",),
                  "An organisation's people, roles or name changed, and the audit log records it"),
        EventSpec("user.deleted", 1, UserDeletedV1, "identity",
                  ("application", "screening", "assessment", "interview", "outcome", "notification", "analytics",
                   "admin"),
                  "A user deleted their account, and every service erases or anonymises their data"),
        EventSpec("pipeline.patch.approved", 1, PipelinePatchApprovedV1, "builder", ("listing",),
                  "The manager approved a pipeline change proposed in chat"),
        EventSpec("pipeline.versioned", 1, PipelineVersionedV1, "listing", ("analytics",),
                  "A new pipeline version was saved"),
        EventSpec("listing.published", 1, ListingPublishedV1, "listing",
                  ("builder", "assessment", "analytics", "notification"),
                  "A listing is live, and assessment pre-generates its OA questions"),
        EventSpec("application.submitted", 1, ApplicationSubmittedV1, "application",
                  ("screening", "listing", "analytics", "notification"),
                  "A candidate applied: resume analysis starts, and the listing stops changing"),
        EventSpec("application.withdrawn", 1, ApplicationWithdrawnV1, "application",
                  ("assessment", "analytics", "notification"),
                  "A candidate withdrew an application, which leaves the ranking"),
        EventSpec("stage.invited", 1, StageInvitedV1, "application",
                  ("assessment", "interview", "notification", "analytics"),
                  "A candidate was invited to a node"),
        EventSpec("stage.started", 1, StageStartedV1, "assessment, interview", ("application", "analytics"),
                  "A candidate started a timed node, and its server timer is running"),
        EventSpec("stage.submitted", 1, StageSubmittedV1, "assessment, interview",
                  ("application", "assessment", "interview", "analytics", "notification"),
                  "A candidate finished a node (or its time ran out), and the producing service starts scoring"),
        EventSpec("stage.scored", 1, StageScoredV1, "screening, assessment, interview",
                  ("application", "outcome", "analytics", "notification"),
                  "A node's score and evidence are ready, or it needs a person to score it"),
        EventSpec("stage.advanced", 1, StageDecidedV1, "application", ("analytics", "notification"),
                  "The manager moved a candidate to the next node"),
        EventSpec("stage.stopped", 1, StageDecidedV1, "application", ("analytics",),
                  "The manager stopped a candidate at a node"),
        EventSpec("stage.extended", 1, StageExtendedV1, "application", ("assessment", "notification", "analytics"),
                  "The manager gave a candidate more time on a take-home, and a missed stage opens again"),
        EventSpec("listing.closed", 1, ListingClosedV1, "listing",
                  ("application", "outcome", "notification", "analytics"),
                  "A listing stopped taking applications; open stages finish or stop, then outcomes follow"),
        EventSpec("applications.settled", 1, ApplicationsSettledV1, "application", ("outcome", "analytics"),
                  "Every open stage run on a closed listing has ended, so outcomes can be computed"),
        EventSpec("outcome.drafts.requested", 1, OutcomeDraftsRequestedV1, "outcome", ("outcome",),
                  "Outcome messages are waiting to be drafted, a batch at a time"),
        EventSpec("outcome.ready", 1, OutcomeReadyV1, "outcome", ("notification", "analytics"),
                  "A closed listing's outcome messages are drafted and ready for the manager"),
        EventSpec("outcome.released", 1, OutcomeReleasedV1, "outcome", ("application", "notification", "analytics"),
                  "Outcomes are now visible to candidates, all at once"),
        EventSpec("listing.moderated", 1, ListingModeratedV1, "listing", ("notification", "analytics"),
                  "An admin hid or restored a listing"),
        EventSpec("quota.granted", 1, QuotaGrantedV1, "plan", ("analytics", "notification"),
                  "Listings were added to a workspace's quota"),
        EventSpec("listing.cap_reached", 1, ListingCapReachedV1, "plan", ("notification", "admin"),
                  "A listing reached its applicant cap and stopped taking applications"),
        EventSpec("ai.usage.recorded", 1, AiUsageRecordedV1, "builder, screening, assessment, interview, outcome",
                  ("plan", "analytics"),
                  "Model calls were made for a workspace; plan counts their cost against the daily budgets"),
        EventSpec("budget.exceeded", 1, BudgetExceededV1, "plan", ("notification", "analytics", "admin"),
                  "A daily AI budget ran out, and new AI work waits until the next day"),
        EventSpec("support.replied", 1, SupportRepliedV1, "admin", ("notification",),
                  "Hirevine answered a support request, and the person who asked is told"),
        EventSpec("candidates.exported", 1, CandidatesExportedV1, "outcome", ("outcome", "admin"),
                  "A hiring team exported candidate reports, which goes in the audit log"),
        EventSpec("export.ready", 1, ExportReadyV1, "outcome", ("notification",),
                  "An export prepared in the background is ready to download"),
        EventSpec("support.received", 1, SupportReceivedV1, "admin", ("notification",),
                  "Someone wrote to support, and the admins who are signed in see it at once"),
        EventSpec("platform.pinged", 1, PlatformPingedV1, "template", ("template",),
                  "Test event for the delivery path"),
    )
}


def validate(type: str, data: dict[str, Any], version: int | None = None) -> tuple[int, dict[str, Any]]:
    spec = CATALOG.get(type)
    if spec is None:
        raise ValueError(f"Unknown event type {type!r}; add it to hirevine_events.catalog")
    if version is not None and version != spec.version:
        raise ValueError(f"{type} is version {spec.version}, not {version}")
    return spec.version, spec.data.model_validate(data).model_dump(mode="json")
