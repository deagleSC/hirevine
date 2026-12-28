"""Public routes under /v1/application (through the gateway) and internal routes under /internal (other
services only, never exposed by the gateway)."""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query, Request, Response, status

from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, Ids, PageLimit, PageNumber, cut, decode, within
from hirevine_core.ratelimit import Limit
from hirevine_events import EventBus

from app.api import schemas
from app.config import Settings
from app.domain import applications as domain
from app.domain import closures
from app.domain import stages as sm
from app.domain.clients import Services
from app.repo import applications as repo
from app.repo import candidates

log = logging.getLogger("hirevine.application")

public = APIRouter(prefix="/v1/application", tags=["application"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

Candidate = require_role("candidate")
Manager = require_role("manager")
Search = Annotated[str, Query(max_length=200, description="Every word has to be in the name, the email or the city")]
#: Dates people pick are days in India.
IST = ZoneInfo("Asia/Kolkata")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _services(request: Request) -> Services:
    return request.app.state.services


def _settings(request: Request) -> Settings:
    return request.app.state.settings


class _AlreadyApplied(Exception):
    pass


# ---- candidates ----------------------------------------------------------------------------------


@public.post("/applications", response_model=schemas.CandidateApplication, status_code=status.HTTP_201_CREATED,
             operation_id="application_apply")
async def apply(body: schemas.NewApplication, request: Request, response: Response,
                principal: Principal = Candidate) -> schemas.CandidateApplication:
    """Apply with an uploaded resume and consent to AI processing. Applying twice returns the first
    application (200, `existing: true`). Resume analysis starts at once."""
    db, bus, services, settings = _db(request), _bus(request), _services(request), _settings(request)
    candidate_id = principal.user_id

    async with db.transaction(principal.claims()) as tx:
        existing = await repo.by_candidate_and_job(tx, candidate_id, body.listing_id)
        if existing:
            response.status_code = status.HTTP_200_OK
            return domain.candidate_view(existing, await repo.runs_for(tx, [existing["id"]]), existing=True)

    await ratelimit.hit(db, f"apply:{candidate_id}", Limit(settings.applies_per_hour, timedelta(hours=1),
                                                           "You've applied to a lot of jobs in the last hour. "
                                                           "Try again a little later."))
    if body.consent.version != settings.consent_version:
        raise Problem(409, "consent_outdated", "The notice has changed since you opened this page",
                      detail="Reload the page, read the notice and apply again.")
    listing = await services.listing(body.listing_id)
    if listing is None or listing.status == "draft":
        raise Problem(404, "listing_not_found", "This job isn't on Hirevine")
    if listing.status != "published" or listing.hidden:
        raise Problem(409, "listing_closed", "This job is no longer taking applications")
    resume = await services.resume(body.resume_id, candidate_id)
    if resume is None or resume.candidate_id != candidate_id:
        raise Problem(404, "resume_not_found", "Upload your resume again")
    if resume.status != "ready":
        raise Problem(409, "resume_not_ready", resume.reason or "This resume couldn't be read. Upload another file.")
    who = await services.user(candidate_id)

    fields = {
        "workspace_id": listing.workspace_id, "job_id": listing.id, "candidate_id": candidate_id,
        "resume_id": resume.id, "listing_title": listing.title, "company": listing.company,
        "candidate_name": who.display_name if who else "", "candidate_email": who.email if who else "",
        "pipeline_version": listing.version, "stages": sm.stage_snapshot(listing.definition),
        "current_ctc_lpa": domain.lakhs(body.current_ctc_lpa), "expected_ctc_lpa": domain.lakhs(body.expected_ctc_lpa),
        "notice_period_days": body.notice_period_days, "current_city": body.current_city,
        "willing_to_relocate": body.willing_to_relocate,
    }
    closed = Problem(409, "applications_closed", "This job has reached its applicant limit",
                     detail="It is no longer taking applications.")
    # The plan service admits the applicant first (one place per candidate per listing). If the
    # application then isn't created, the place is given back.
    admitted = await services.admit(listing, candidate_id)
    if admitted is False:
        raise closed
    try:
        # System claims: the stub's applicant count is in a table only the service itself reaches.
        async with db.transaction(SYSTEM_CLAIMS) as tx:
            if admitted is None and not await repo.stub_admit(tx, listing.id, listing.workspace_id,
                                                              settings.applicant_cap):
                raise closed
            app = await repo.create(tx, fields)
            if app is None:
                raise _AlreadyApplied
            await repo.add_consent(tx, application_id=app["id"], workspace_id=app["workspace_id"],
                                   candidate_id=candidate_id, kind="ai_processing", version=body.consent.version)
            run = await repo.add_run(tx, app=app, node_type="resume_analysis", position=0, status="submitted",
                                     deadline=None)
            assert run is not None
            await repo.add_history(tx, run, "submitted", actor="candidate", actor_id=candidate_id, from_status="")
            await bus.publish(tx, bus.event(
                "application.submitted", subject=app["id"], workspace_id=app["workspace_id"],
                data={"application_id": app["id"], "listing_id": app["job_id"], "candidate_id": candidate_id,
                      "resume_id": resume.id, "pipeline_version": app["pipeline_version"]}))
            return domain.candidate_view(app, [run])
    except _AlreadyApplied:  # a concurrent request applied first; nothing above was kept, and the place
        # the plan service holds is that application's own
        async with db.transaction(principal.claims()) as tx:
            existing = await repo.by_candidate_and_job(tx, candidate_id, body.listing_id)
            assert existing is not None
            response.status_code = status.HTTP_200_OK
            return domain.candidate_view(existing, await repo.runs_for(tx, [existing["id"]]), existing=True)
    except Exception:
        if admitted:
            await services.release(listing, candidate_id)
        raise


@public.get("/applications/mine", response_model=schemas.CandidateApplicationPage,
            operation_id="application_mine")
async def mine(request: Request, listing_id: uuid.UUID | None = None, cursor: str | None = None,
               limit: PageLimit = DEFAULT_LIMIT, principal: Principal = Candidate) -> schemas.CandidateApplicationPage:
    """The candidate's applications, newest first. `listing_id` finds the one for a job, if they applied."""
    async with _db(request).transaction(principal.claims()) as tx:
        apps = await repo.for_candidate(tx, principal.user_id, job_id=listing_id, before=decode(cursor),
                                        limit=limit + 1)
        apps, next_cursor = cut(apps, limit, "created_at")
        runs = await repo.runs_by_application(tx, [a["id"] for a in apps])
        dates = await repo.reply_dates(tx, [(a["workspace_id"], a["job_id"]) for a in apps])
    return schemas.CandidateApplicationPage(
        items=[domain.candidate_view(a, runs[a["id"]], reply_by=dates.get(a["job_id"])) for a in apps],
        next_cursor=next_cursor)


@public.get("/applications/mine/{application_id}", response_model=schemas.CandidateApplication,
            operation_id="application_mine_get")
async def mine_one(application_id: uuid.UUID, request: Request,
                   principal: Principal = Candidate) -> schemas.CandidateApplication:
    async with _db(request).transaction(principal.claims()) as tx:
        app = domain.require_candidate(principal, await repo.get(tx, application_id))
        dates = await repo.reply_dates(tx, [(app["workspace_id"], app["job_id"])])
        return domain.candidate_view(app, await repo.runs_for(tx, [app["id"]]), reply_by=dates.get(app["job_id"]))


@public.post("/applications/mine/{application_id}/withdraw", response_model=schemas.CandidateApplication,
             operation_id="application_withdraw")
async def withdraw(application_id: uuid.UUID, request: Request,
                   principal: Principal = Candidate) -> schemas.CandidateApplication:
    """Withdraw an application: it leaves the ranking and consent to AI processing is withdrawn with it."""
    async with _db(request).transaction(principal.claims()) as tx:
        app = domain.require_candidate(principal, await repo.get(tx, application_id, for_update=True))
        await domain.withdraw(tx, _bus(request), app, actor="candidate", actor_id=principal.user_id)
        app = await repo.get(tx, application_id)
        assert app is not None
        view = domain.candidate_view(app, await repo.runs_for(tx, [app["id"]]))
    # A withdrawal can be the last thing a closed listing waits for. The closure isn't the candidate's to read.
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        await closures.settle(tx, _bus(request), app["job_id"])
    return view


# ---- managers ------------------------------------------------------------------------------------


async def _closing(tx: Tx, listing_id: uuid.UUID, principal: Principal) -> tuple[schemas.Closure | None, date | None]:
    """How the listing is closing, if it is, and the day its candidates were given."""
    closure = await repo.closure(tx, listing_id)
    workspace = principal.workspace_id
    dates = await repo.reply_dates(tx, [(workspace, listing_id)] if workspace else [])
    if closure is None:
        return None, dates.get(listing_id)
    return schemas.Closure(**{k: closure[k] for k in ("mode", "cutoff_at", "closed_at", "settled_at")},
                           open_runs=await repo.open_runs(tx, listing_id)), dates.get(listing_id)


@public.get("/listings/{listing_id}/candidates", response_model=schemas.CandidatesPage,
            operation_id="application_candidates")
async def candidates_page(listing_id: uuid.UUID, request: Request, show: schemas.Show = "all", q: Search = "",
                          sort: schemas.Sort = "waiting", ids: Ids = None, page: PageNumber = 1,
                          page_size: PageLimit = DEFAULT_LIMIT, principal: Principal = Manager
                          ) -> schemas.CandidatesPage:
    """A page of a listing's candidates with the stage they're at, their scores and the AI's recommendation. `ids`
    keeps only the people named. A page past the end answers with the last one."""
    who = candidates.Who(listing_id, show=show, search=q, ids=ids)
    async with _db(request).transaction(principal.claims()) as tx:
        total, waiting = await candidates.count(tx, who)
        page = within(page, page_size, total)
        found = await candidates.page(tx, who, sort=sort, offset=(page - 1) * page_size, limit=page_size)
        apps = await repo.by_ids(tx, found)
        runs = await repo.runs_by_application(tx, found)
    return schemas.CandidatesPage(items=[domain.board_row(apps[a], runs[a]) for a in found], page=page,
                                  page_size=page_size, total=total, waiting=waiting)


@public.get("/listings/{listing_id}/candidates/summary", response_model=schemas.CandidatesSummary,
            operation_id="application_candidates_summary")
async def candidates_summary(listing_id: uuid.UUID, request: Request, principal: Principal = Manager
                             ) -> schemas.CandidatesSummary:
    """How many candidates are at each stage, how many wait on the manager, and how the listing is closing."""
    async with _db(request).transaction(principal.claims()) as tx:
        groups = await candidates.groups(tx, listing_id)
        closure, reply_by = await _closing(tx, listing_id, principal)
    return schemas.CandidatesSummary(
        listing_id=listing_id, total=sum(g["n"] for g in groups), waiting=sum(g["waiting"] for g in groups),
        recommended=sum(g["recommended"] for g in groups), counts={g["place"]: g["n"] for g in groups},
        closure=closure, reply_by=reply_by)


@public.get("/listings/{listing_id}/candidates/queue", response_model=schemas.CandidatesQueue,
            operation_id="application_candidates_queue")
async def candidates_queue(listing_id: uuid.UUID, request: Request, show: schemas.Show = "all", q: Search = "",
                           cursor: str | None = None, limit: PageLimit = DEFAULT_LIMIT,
                           principal: Principal = Manager) -> schemas.CandidatesQueue:
    """Everyone waiting on the manager, in the order to review them: the furthest stage first, then the highest score.
    `show` and `q` narrow it as they do the table. Empty once the listing closes."""
    who = candidates.Who(listing_id, show=show, search=q)
    async with _db(request).transaction(principal.claims()) as tx:
        rows = await candidates.queue(tx, who, after=candidates.decode_place(cursor), limit=limit + 1)
    more = candidates.encode_place(rows[limit - 1]) if len(rows) > limit else None
    return schemas.CandidatesQueue(items=[domain.queue_row(r) for r in rows[:limit]], next_cursor=more)


@public.get("/listings/{listing_id}/board", response_model=schemas.Board, operation_id="application_board",
            deprecated=True)
async def board(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Board:
    """Every candidate for a listing at once. Being replaced by `/candidates`, `/candidates/summary` and
    `/candidates/queue`: it goes once no app that reads it is live."""
    async with _db(request).transaction(principal.claims()) as tx:
        apps = await repo.for_job(tx, listing_id)
        runs = await repo.runs_by_application(tx, [a["id"] for a in apps])
        closure, reply_by = await _closing(tx, listing_id, principal)
    rows = [domain.board_row(a, runs[a["id"]]) for a in apps]
    counts: dict[str, int] = {}
    for row in rows:
        key = "withdrawn" if row.status == "withdrawn" else (row.current.node_type if row.current else "none")
        counts[key] = counts.get(key, 0) + 1
    return schemas.Board(listing_id=listing_id, rows=rows, counts=counts, closure=closure, reply_by=reply_by)


@public.put("/listings/{listing_id}/reply-date", response_model=schemas.ReplyDate,
            operation_id="application_set_reply_date")
async def set_reply_date(listing_id: uuid.UUID, body: schemas.ReplyDate, request: Request,
                         principal: Principal = Manager) -> schemas.ReplyDate:
    """Tell everyone who applied when to expect a decision. It shows on their application until outcomes are
    released. It can be moved or taken back."""
    if body.reply_by is not None and body.reply_by < datetime.now(IST).date():
        raise Problem(400, "date_passed", "Choose today or a later day")
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    async with _db(request).transaction(principal.claims()) as tx:
        await repo.set_reply_date(tx, principal.workspace_id, listing_id, body.reply_by)
    return body


@public.get("/overview", response_model=schemas.ListingOverviews, operation_id="application_overview")
async def overview(request: Request, principal: Principal = Manager) -> schemas.ListingOverviews:
    """The workspace's listings with who is waiting on the team, longest wait first."""
    async with _db(request).transaction(principal.claims()) as tx:
        return schemas.ListingOverviews.whole([schemas.ListingOverview(**row) for row in await repo.overview(tx)])


@internal.get("/listings/{listing_id}/snapshot", response_model=schemas.PipelineSnapshot)
async def snapshot(listing_id: uuid.UUID, workspace_id: uuid.UUID, request: Request,
                   caller: str = require_service("builder", "outcome")) -> schemas.PipelineSnapshot:
    """Every candidate for a listing with every stage they've reached: for the builder's read-only pipeline
    assistant, and for the outcome service's scores. Runs as a manager of `workspace_id`, so RLS keeps it to that
    workspace's listing."""
    claims = {"role": "manager", "workspace_id": str(workspace_id), "sub": None}
    async with _db(request).transaction(claims) as tx:
        apps = await repo.for_job(tx, listing_id)
        runs = await repo.runs_by_application(tx, [a["id"] for a in apps])
    rows = []
    for a in apps:
        mine = runs[a["id"]]
        rows.append(schemas.SnapshotRow(**domain.board_row(a, mine).model_dump(),
                                        stages=[domain.stage_run(a, r) for r in mine]))
    return schemas.PipelineSnapshot(listing_id=listing_id, rows=rows)


@public.get("/applications/{application_id}", response_model=schemas.ApplicationDetail,
            operation_id="application_detail")
async def detail(application_id: uuid.UUID, request: Request, principal: Principal = Manager
                 ) -> schemas.ApplicationDetail:
    async with _db(request).transaction(principal.claims()) as tx:
        app = await repo.get(tx, application_id)
        if app is None:
            raise Problem(404, "not_found", "No such application")
        runs = await repo.runs_for(tx, [app["id"]])
        hist = await repo.history(tx, app["id"])
        consents = await repo.consents(tx, app["id"])
    row = domain.board_row(app, runs)
    return schemas.ApplicationDetail(
        **row.model_dump(), listing_title=app["listing_title"], stages=[domain.stage_run(app, r) for r in runs],
        history=[schemas.HistoryEntry(**{k: h[k] for k in schemas.HistoryEntry.model_fields}) for h in hist],
        consents=consents)


@public.post("/listings/{listing_id}/decisions", response_model=schemas.StageDecisionResult,
             operation_id="application_decide")
async def decide(listing_id: uuid.UUID, body: schemas.StageDecision, request: Request,
                 principal: Principal = Manager) -> schemas.StageDecisionResult:
    """Advance or stop candidates at their current stage. Stopping always takes this call: the AI never
    stops anyone. Candidates who can't be moved are listed in `skipped` with the reason."""
    if body.action == "stop" and body.all_recommended:
        raise Problem(400, "stop_needs_names", "Name the candidates to stop")
    changed: list[uuid.UUID] = []
    skipped: list[schemas.Skipped] = []
    async with _db(request).transaction(principal.claims()) as tx:
        await closures.ensure_open(tx, listing_id)
        apps = {a["id"]: a for a in await repo.for_job(tx, listing_id)}
        runs = await repo.runs_by_application(tx, list(apps))
        current = {aid: domain.current_run(runs[aid]) for aid in apps}
        if body.all_recommended:
            targets = [aid for aid, r in current.items()
                       if r and r["status"] == "scored" and r["recommendation"] == "advance"
                       and apps[aid]["status"] == "active"]
        else:
            targets = list(dict.fromkeys(body.application_ids))
        for aid in targets:
            app, run = apps.get(aid), current.get(aid)
            if app is None or run is None:
                skipped.append(schemas.Skipped(application_id=aid, reason="Not an application for this listing"))
                continue
            run = await repo.run(tx, run["id"], for_update=True)
            assert run is not None
            if app["status"] != "active":
                skipped.append(schemas.Skipped(application_id=aid, reason="Withdrawn"))
            elif run["node_type"] == "outcome":
                skipped.append(schemas.Skipped(application_id=aid, reason="Already at the final decision"))
            elif body.action == "advance" and run["status"] != "scored":
                skipped.append(schemas.Skipped(application_id=aid,
                                               reason=f"Not scored yet ({sm.label_status(run['status'])})"))
            elif body.action == "stop" and run["status"] not in ("scored", "failed", "missed"):
                skipped.append(schemas.Skipped(application_id=aid,
                                               reason=f"Can't stop a {sm.label_status(run['status'])} stage"))
            elif body.action == "advance":
                await domain.advance(tx, _bus(request), app, run, by="manager", actor_id=principal.user_id,
                                     note=body.note)
                changed.append(aid)
            else:
                await domain.stop(tx, _bus(request), app, run, actor_id=principal.user_id, note=body.note)
                changed.append(aid)
    return schemas.StageDecisionResult(changed=changed, skipped=skipped)


@public.post("/stage-runs/{run_id}/override", response_model=schemas.ApplicationDetail,
             operation_id="application_override")
async def override(run_id: uuid.UUID, body: schemas.Override, request: Request,
                   principal: Principal = Manager) -> schemas.ApplicationDetail:
    """Score a stage by hand: the AI's score is kept beside it, and the note goes in the audit trail."""
    async with _db(request).transaction(principal.claims()) as tx:
        run = await repo.run(tx, run_id, for_update=True)
        if run is None:
            raise Problem(404, "not_found", "No such stage")
        app = await repo.get(tx, run["application_id"])
        assert app is not None
        if run["status"] not in ("scored", "failed"):
            raise Problem(409, "not_overridable", "Only a scored stage, or one that couldn't be scored, can be changed")
        await domain.override(tx, run, app, body, principal.user_id)
    return await detail(app["id"], request, principal)


@public.post("/stage-runs/{run_id}/extend", response_model=schemas.ApplicationDetail,
             operation_id="application_extend")
async def extend(run_id: uuid.UUID, body: schemas.Extension, request: Request,
                 principal: Principal = Manager) -> schemas.ApplicationDetail:
    """Give a candidate more time on a take-home: once per candidate, while it is open or after it was missed.
    The candidate is told the new deadline."""
    async with _db(request).transaction(principal.claims()) as tx:
        run = await repo.run(tx, run_id, for_update=True)
        if run is None:
            raise Problem(404, "not_found", "No such stage")
        app = await repo.get(tx, run["application_id"])
        assert app is not None
        if app["status"] != "active":
            raise Problem(409, "not_active", "This application is closed")
        await closures.ensure_open(tx, app["job_id"])
        await domain.extend(tx, _bus(request), app, run, body, principal.user_id)
    return await detail(app["id"], request, principal)
