"""Public routes under /v1/listing (through the gateway) and internal routes under /internal (the builder
service only, never exposed by the gateway)."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Query, Request, status

from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_core.errors import Problem
from hirevine_core.http import call_internal
from hirevine_core.pagination import (
    DEFAULT_LIMIT,
    CursorPage,
    Ids,
    PageLimit,
    PageNumber,
    decode,
    decode_number,
    turn,
)
from hirevine_events import EventBus
from hirevine_pipeline import PipelineDefinition, default_pipeline

from app.api import schemas
from app.domain import listings as domain
from app.domain.plan import PlanClient
from app.repo import listings

log = logging.getLogger("hirevine.listing")

public = APIRouter(prefix="/v1/listing", tags=["listing"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _plan(request: Request) -> PlanClient:
    return request.app.state.plan


def _workspace(principal: Principal) -> uuid.UUID:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    return principal.workspace_id


async def _view(db: Database, claims: dict[str, Any], job_id: uuid.UUID) -> schemas.Listing:
    async with db.transaction(claims) as tx:
        job, ver = await domain.load(tx, job_id)
    return domain.view(job, ver)


# ---- listings ---------------------------------------------------------------------------------


@public.get("/listings", response_model=schemas.ListingPage, operation_id="listing_list")
async def list_listings(request: Request, principal: Principal = Manager, limit: PageLimit = DEFAULT_LIMIT,
                        cursor: str | None = None, page: PageNumber | None = None,
                        ids: Ids = None) -> schemas.ListingPage:
    """The workspace's listings, newest first. `ids` asks for those listings alone, all in one page, such as for the
    titles of the listings another page shows."""
    _workspace(principal)
    limit = len(ids) if ids else limit
    async with _db(request).transaction(principal.claims()) as tx:
        rows, rest = await turn(lambda n, o: listings.list_for_workspace(tx, n, decode(cursor), ids, o),
                                page, limit, "created_at")
    return schemas.ListingPage(items=[domain.summary(r) for r in rows], **rest)


@public.post("/listings", response_model=schemas.Listing, status_code=status.HTTP_201_CREATED,
             operation_id="listing_create")
async def create_listing(body: schemas.NewListing, request: Request, principal: Principal = Manager) -> schemas.Listing:
    """Start a listing from the form: the details given and the five default steps."""
    workspace_id = _workspace(principal)
    definition = default_pipeline()
    async with _db(request).transaction(principal.claims()) as tx:
        job = await listings.create(tx, workspace_id=workspace_id, created_by=principal.user_id,
                                    fields=body.model_dump(), definition=definition.model_dump(mode="json"),
                                    schema_version=definition.schema_version, policy_flags=[], thread_id=None)
        assert job is not None
        job, ver = await domain.load(tx, job["id"])
    return domain.view(job, ver)


@public.get("/listings/{listing_id}", response_model=schemas.Listing, operation_id="listing_get")
async def get_listing(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Listing:
    return await _view(_db(request), principal.claims(), listing_id)


@public.patch("/listings/{listing_id}", response_model=schemas.Listing, operation_id="listing_update")
async def update_listing(listing_id: uuid.UUID, body: schemas.ListingFields, request: Request,
                         principal: Principal = Manager) -> schemas.Listing:
    fields = body.model_dump(exclude_unset=True)
    for required in ("title", "description"):
        if required in fields and fields[required] is None:
            fields.pop(required)
    async with _db(request).transaction(principal.claims()) as tx:
        job, _ = await domain.load(tx, listing_id, for_update=True)
        domain.ensure_editable(job)
        await listings.update_fields(tx, listing_id, {k: ("" if v is None and k != "seniority" else v)
                                                      for k, v in fields.items()})
        job, ver = await domain.load(tx, listing_id)
    return domain.view(job, ver)


# ---- pipeline ---------------------------------------------------------------------------------


@public.get("/listings/{listing_id}/versions", response_model=schemas.VersionPage,
            operation_id="listing_versions")
async def list_versions(listing_id: uuid.UUID, request: Request, cursor: str | None = None,
                        limit: PageLimit = DEFAULT_LIMIT, principal: Principal = Manager) -> schemas.VersionPage:
    async with _db(request).transaction(principal.claims()) as tx:
        await domain.load(tx, listing_id)
        rows = await listings.versions(tx, listing_id, decode_number(cursor), limit + 1)
    page = [schemas.VersionSummary(version=r["version"], parent_version=r["parent_version"], source=r["source"],
                                   changes=r["changes"] or [], created_by=r["created_by"], created_at=r["created_at"])
            for r in rows[:limit]]
    return schemas.VersionPage(items=page, next_cursor=str(page[-1].version) if len(rows) > limit else None)


@public.put("/listings/{listing_id}/pipeline", response_model=schemas.SaveResult, operation_id="listing_save_pipeline")
async def save_pipeline(listing_id: uuid.UUID, body: schemas.SavePipeline, request: Request,
                        principal: Principal = Manager) -> schemas.SaveResult:
    """Save the pipeline from the form view as a new version. `base_version` must be the current version,
    so a change made in chat meanwhile is never overwritten."""
    async with _db(request).transaction(principal.claims()) as tx:
        changed, changes, entries = await domain.save_form(tx, _bus(request), listing_id, body.base_version,
                                                           body.definition, principal.user_id)
        job, ver = await domain.load(tx, listing_id)
    return schemas.SaveResult(listing=domain.view(job, ver), changed=changed, changes=changes, diff=entries)


# ---- policy flags -----------------------------------------------------------------------------


@public.post("/listings/{listing_id}/policy/confirm", response_model=schemas.Listing,
             operation_id="listing_confirm_flag")
async def confirm_flag(listing_id: uuid.UUID, body: schemas.ConfirmFlag, request: Request,
                       principal: Principal = Manager) -> schemas.Listing:
    """Confirm a flagged line is a genuine requirement of the job (with a reason), which unblocks publishing."""
    async with _db(request).transaction(principal.claims()) as tx:
        job, ver = await domain.load(tx, listing_id, for_update=True)
        policy = domain.view(job, ver).policy
        flag = next((f for f in policy.open if f.key == body.key), None)
        if flag is None:
            raise Problem(404, "flag_not_found", "That line is no longer flagged")
        await listings.set_confirmations(tx, listing_id, [*(job["policy_confirmations"] or []),
                                                          domain.confirmation(flag, body.reason, principal.user_id)])
        job, ver = await domain.load(tx, listing_id)
    return domain.view(job, ver)


@public.post("/listings/{listing_id}/policy/fix", response_model=schemas.Listing, operation_id="listing_fix_flag")
async def fix_flag(listing_id: uuid.UUID, body: schemas.FixFlag, request: Request,
                   principal: Principal = Manager) -> schemas.Listing:
    """Make the suggested edit for a flagged line in the title or description."""
    async with _db(request).transaction(principal.claims()) as tx:
        job, ver = await domain.load(tx, listing_id, for_update=True)
        domain.ensure_editable(job)
        definition = PipelineDefinition.model_validate(ver["definition"])
        flag = next((f for f in domain.policy_flags(job, definition) if f.key == body.key), None)
        if flag is None:
            raise Problem(404, "flag_not_found", "That line is no longer flagged")
        edit = domain.suggested_fix(job, flag)
        if edit is None:
            raise Problem(409, "no_suggestion", "There is no ready-made wording for this line",
                          detail="Edit it in the details, or keep it with a reason.")
        await listings.update_fields(tx, listing_id, {flag.field: edit[1].strip()})
        job, ver = await domain.load(tx, listing_id)
    return domain.view(job, ver)


# ---- publish (saga) ---------------------------------------------------------------------------


@public.post("/listings/{listing_id}/publish", response_model=schemas.Listing, operation_id="listing_publish")
async def publish(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Listing:
    """Publish saga: check the listing, reserve a slot on the plan, then mark it published and write
    `listing.published` in one transaction. If that transaction fails, the reservation is released."""
    workspace_id = _workspace(principal)
    db, bus, plan = _db(request), _bus(request), _plan(request)
    current = await _view(db, principal.claims(), listing_id)
    if current.status == "published":
        return current
    if current.blockers:
        raise Problem(409, "publish_blocked", current.blockers[0].message,
                      blockers=[b.model_dump() for b in current.blockers])

    company = await _workspace_name(request, workspace_id)
    reservation = await plan.reserve(listing_id, workspace_id)
    if not reservation.ok:
        n = reservation.quota
        raise Problem(409, "plan_limit", f"Your plan allows {n} listing{'' if n == 1 else 's'}",
                      detail="Your draft is saved. Contact us to raise your limit.", listings_quota=n)
    try:
        async with db.transaction(principal.claims()) as tx:
            job = await listings.mark_published(tx, listing_id, company)
            if job is None:  # published by a concurrent request: keep the reservation, it is the same listing
                job, ver = await domain.load(tx, listing_id)
                return domain.view(job, ver)
            await bus.publish(tx, bus.event("listing.published", subject=listing_id, workspace_id=workspace_id,
                                            data={"listing_id": listing_id, "version": job["current_version"]}))
            job, ver = await domain.load(tx, listing_id)
    except Exception:
        log.exception("publish failed after the reservation; releasing it")
        await plan.release(listing_id, workspace_id)
        raise
    return domain.view(job, ver)


# ---- close ------------------------------------------------------------------------------------


MAX_CUTOFF_DAYS = 30
DEFAULT_CUTOFF_DAYS = 3


@public.post("/listings/{listing_id}/close", response_model=schemas.Listing, operation_id="listing_close")
async def close(listing_id: uuid.UUID, body: schemas.CloseListing, request: Request,
                principal: Principal = Manager) -> schemas.Listing:
    """Close a listing: it leaves the job board and stops taking applications at once, and `listing.closed` tells
    the application service what to do with candidates still in a stage. Outcomes are drafted once every stage
    has ended. Closing a waiting listing again with `mode: stop` stops waiting. A closed listing still counts
    against the plan."""
    now = datetime.now(UTC)
    cutoff = None
    if body.mode == "wait":
        cutoff = body.cutoff_at or now + timedelta(days=DEFAULT_CUTOFF_DAYS)
        if cutoff.tzinfo is None:
            raise Problem(400, "cutoff_without_zone", "Give the cut-off with a time zone")
        if cutoff <= now:
            raise Problem(400, "cutoff_in_past", "The cut-off must be in the future")
        if cutoff > now + timedelta(days=MAX_CUTOFF_DAYS):
            raise Problem(400, "cutoff_too_far", f"The cut-off can be at most {MAX_CUTOFF_DAYS} days away")
    async with _db(request).transaction(principal.claims()) as tx:
        job, _ = await domain.load(tx, listing_id, for_update=True)
        if job["status"] == "draft":
            raise Problem(409, "listing_draft", "A draft cannot be closed", detail="Only a published listing closes.")
        if job["status"] == "closed" and not (job["close_mode"] == "wait" and body.mode == "stop"):
            raise Problem(409, "listing_closed", "This listing is already closed")
        changed = await listings.close(tx, listing_id, body.mode, cutoff)
        if changed:
            await _bus(request).publish(tx, _bus(request).event(
                "listing.closed", subject=listing_id, workspace_id=job["workspace_id"],
                data={"listing_id": listing_id, "mode": body.mode, "cutoff_at": cutoff}))
        job, ver = await domain.load(tx, listing_id)
    return domain.view(job, ver)


async def _workspace_name(request: Request, workspace_id: uuid.UUID) -> str:
    """The company name shown on the job board. Best effort: a listing publishes without it."""
    settings = request.app.state.settings
    try:
        resp = await call_internal(settings, "identity", settings.identity_url, "GET",
                                   f"/internal/workspaces/{workspace_id}")
        if resp.status_code == 200:
            return str(resp.json().get("name", ""))[:120]
    except Exception:
        log.warning("could not read the workspace name for %s", workspace_id)
    return ""


# ---- public job board (no sign-in) -------------------------------------------------------------


@public.get("/public/listings", response_model=schemas.PublicListingPage, operation_id="listing_board")
async def board(request: Request, q: str = Query("", max_length=100), limit: PageLimit = DEFAULT_LIMIT,
                cursor: str | None = None, page: PageNumber | None = None) -> schemas.PublicListingPage:
    """Published listings, newest first. `q` matches words in the title, company, location or summary."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        rows, rest = await turn(lambda n, o: listings.board(tx, query=q, limit=n, before=decode(cursor), offset=o),
                                page, limit, "published_at")
    return schemas.PublicListingPage(items=[domain.public_summary(r) for r in rows], **rest)


@public.get("/public/listings/{listing_id}", response_model=schemas.PublicListing, operation_id="listing_board_get")
async def board_listing(listing_id: uuid.UUID, request: Request) -> schemas.PublicListing:
    """One listing's public page. Drafts don't exist here; a closed listing shows but takes no applications."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        job = await listings.get(tx, listing_id)
        if job is None or job["status"] == "draft" or job["published_at"] is None or job["hidden_at"]:
            raise Problem(404, "not_found", "This job is not on Hirevine")
        ver = await listings.version(tx, listing_id, job["current_version"])
    assert ver is not None
    return schemas.PublicListing(**domain.public_summary(job).model_dump(), description=job["description"],
                                 open=job["status"] == "published", steps=domain.public_steps(ver["definition"]))


# ---- internal: other services -------------------------------------------------------------------


@internal.get("/listings/{listing_id}/service-view", response_model=schemas.ServiceListing)
async def service_view(listing_id: uuid.UUID, request: Request, version: int | None = None,
                       caller: str = require_service("application", "screening", "notification", "assessment",
                                                     "interview", "outcome", "analytics")) -> schemas.ServiceListing:
    """A listing for another service: its status and the pipeline of `version` (default: the current one,
    which new applicants get)."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        job = await listings.get(tx, listing_id)
        if job is None:
            raise Problem(404, "not_found", "No such listing")
        v = version or job["current_version"]
        ver = await listings.version(tx, listing_id, v)
        if ver is None:
            raise Problem(404, "not_found", "No such pipeline version")
    return schemas.ServiceListing(id=job["id"], workspace_id=job["workspace_id"], title=job["title"],
                                  company=job["company"], description=job.get("description") or "",
                                  seniority=job.get("seniority"), status=job["status"],
                                  hidden=job["hidden_at"] is not None,
                                  current_version=job["current_version"], version=v, definition=ver["definition"],
                                  closed_at=job["closed_at"])


# ---- internal: the builder agent's tools --------------------------------------------------------


def _system_in(workspace_id: uuid.UUID) -> dict[str, Any]:
    """Act inside one workspace on the caller's behalf: RLS still limits rows to that workspace."""
    return {"role": "manager", "workspace_id": str(workspace_id), "sub": None}


@internal.post("/listings", response_model=schemas.Listing, status_code=status.HTTP_201_CREATED)
async def internal_create(body: schemas.InternalCreate, request: Request,
                          caller: str = require_service("builder")) -> schemas.Listing:
    """Create the draft the builder chat wrote. Creating twice from one thread returns the first listing."""
    async with _db(request).transaction(_system_in(body.workspace_id)) as tx:
        job = await listings.create(
            tx, workspace_id=body.workspace_id, created_by=body.actor_id,
            fields=body.model_dump(include={"title", "summary", "description", "location", "seniority"}),
            definition=body.definition.model_dump(mode="json"), schema_version=body.definition.schema_version,
            policy_flags=[f.model_dump() for f in body.policy_flags], thread_id=body.thread_id)
        if job is None:
            job = await listings.by_thread(tx, body.thread_id)
            assert job is not None
        job, ver = await domain.load(tx, job["id"])
    return domain.view(job, ver)


@internal.get("/listings/{listing_id}", response_model=schemas.InternalListing)
async def internal_get(listing_id: uuid.UUID, workspace_id: uuid.UUID, request: Request,
                       caller: str = require_service("builder")) -> schemas.InternalListing:
    async with _db(request).transaction(_system_in(workspace_id)) as tx:
        job, ver = await domain.load(tx, listing_id)
    return schemas.InternalListing(id=job["id"], workspace_id=job["workspace_id"], title=job["title"],
                                   description=job["description"], status=job["status"],
                                   current_version=job["current_version"], definition=ver["definition"],
                                   can_publish=domain.view(job, ver).can_publish)


@internal.post("/listings/{listing_id}/patches", response_model=schemas.PatchResult)
async def internal_patch(listing_id: uuid.UUID, body: schemas.InternalPatch, request: Request,
                         caller: str = require_service("builder")) -> schemas.PatchResult:
    async with _db(request).transaction(_system_in(body.workspace_id)) as tx:
        return await domain.apply_chat_patch(tx, _bus(request), listing_id, patch_id=body.patch_id,
                                             base_version=body.base_version, operations=body.operations,
                                             changes=body.changes, actor_id=body.actor_id)


@internal.post("/listings/{listing_id}/undo", response_model=schemas.PatchResult)
async def internal_undo(listing_id: uuid.UUID, body: schemas.InternalUndo, request: Request,
                        caller: str = require_service("builder")) -> schemas.PatchResult:
    async with _db(request).transaction(_system_in(body.workspace_id)) as tx:
        return await domain.undo_version(tx, _bus(request), listing_id, body.version, body.actor_id)


# ---- internal: the admin service ---------------------------------------------------------------


@internal.get("/admin/listings", response_model=CursorPage[schemas.AdminListing])
async def admin_listings(request: Request, q: str = Query("", max_length=100), status: str | None = None,
                         hidden: bool | None = None, workspace_id: uuid.UUID | None = None,
                         ids: Ids = None, cursor: str | None = None, page: PageNumber | None = None,
                         limit: int = Query(DEFAULT_LIMIT, ge=1, le=200),  # an organisation's page shows 200 at once
                         caller: str = require_service("admin")) -> CursorPage[schemas.AdminListing]:
    """Listings on the board, for moderation. A workspace's, or those named by `ids`, include drafts."""
    limit = len(ids) if ids else limit
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        rows, rest = await turn(
            lambda n, o: listings.admin_search(tx, query=q.strip(), status=status, hidden=hidden, ids=ids,
                                               workspace_id=workspace_id, before=decode(cursor), limit=n, offset=o),
            page, limit, "sort_at")
    return CursorPage(items=[domain.admin_view(r) for r in rows], **rest)


@internal.post("/admin/listings/{listing_id}/moderation", response_model=schemas.AdminListing)
async def moderate(listing_id: uuid.UUID, body: schemas.Moderate, request: Request,
                   caller: str = require_service("admin")) -> schemas.AdminListing:
    """Hide a listing that breaks the content policy, or restore it. Announced as listing.moderated, so
    the manager is told."""
    bus = _bus(request)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        job = await listings.get(tx, listing_id)
        if job is None:
            raise Problem(404, "not_found", "No such listing")
        changed = await listings.set_hidden(tx, listing_id, body.reason if body.action == "hide" else None)
        if changed:
            await bus.publish(tx, bus.event("listing.moderated", subject=listing_id, workspace_id=job["workspace_id"],
                                            data={"listing_id": listing_id, "action": body.action}))
        job = changed or job
    return domain.admin_view(job)
