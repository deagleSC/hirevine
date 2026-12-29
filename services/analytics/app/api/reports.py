"""Organisation reports under /v1/analytics/reports: generate one for a period, reopen or delete a saved one, and read
the decisions behind it. Managers, their own workspace under RLS."""

from __future__ import annotations

import uuid
from datetime import datetime, time, timedelta

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal, require_role
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, CursorPage, PageLimit, PageNumber, cut, decode, turn

from app.api import schemas
from app.api.common import claims_of, db_of, services_of
from app.domain import metrics, reports
from app.repo import facts
from app.repo import reports as repo

router = APIRouter(prefix="/v1/analytics/reports", tags=["analytics"])
Manager = require_role("manager")


@router.post("", response_model=schemas.SavedReport, status_code=201, operation_id="analytics_generate_report")
async def generate(body: schemas.NewReport, request: Request, principal: Principal = Manager) -> schemas.SavedReport:
    """Work a report out from today's facts and save it. Its numbers stay as they are from then on."""
    claims = claims_of(principal)
    if body.end > metrics.today_ist():
        raise Problem(422, "period_in_future", "The period can't end after today")
    wanted = list(dict.fromkeys(body.listing_ids)) if body.listing_ids is not None else None
    async with db_of(request).transaction(claims) as tx:
        listings = await facts.listings(tx, wanted)
        if wanted is not None and len(listings) != len(wanted):
            raise Problem(404, "listing_not_found", "One of these listings isn't in your organisation or was never "
                                                    "published")
        apps, runs = await facts.applications(tx), await facts.stage_runs(tx)
    ids = {r["listing_id"] for r in listings}
    period = reports.Period(body.start, body.end)
    found = reports.Facts(listings=listings, apps=[a for a in apps if a["listing_id"] in ids],
                          runs=[r for r in runs if r["listing_id"] in ids])
    services = services_of(request)
    if body.kind == "hiring_summary":
        found.decisions = await services.decisions([r["listing_id"] for r in listings if r["released_at"]])
        if reports.missing_outcomes(found, period):
            # Saved for good, so a shortlist of 0 that isn't true would be worse than no report.
            raise Problem(503, "outcomes_unavailable", "Outcomes can't be read right now",
                          "Wait a minute, then generate the report again.")
    if body.kind == "usage":
        assert principal.workspace_id is not None  # claims_of checked it
        found.plan = await services.plan(principal.workspace_id)
    content = schemas.ReportContent.model_validate(reports.BUILD[body.kind](found, period))
    async with db_of(request).transaction(claims) as tx:
        row = await repo.save(tx, workspace_id=principal.workspace_id, kind=body.kind, start=body.start,
                              end=body.end, listing_ids=wanted, content=content.model_dump(mode="json"),
                              created_by=principal.user_id)
    return schemas.SavedReport.model_validate(row)


@router.get("", response_model=CursorPage[schemas.SavedReportSummary], operation_id="analytics_reports")
async def saved(request: Request, principal: Principal = Manager, cursor: str | None = None,
                page: PageNumber | None = None,
                limit: PageLimit = DEFAULT_LIMIT) -> CursorPage[schemas.SavedReportSummary]:
    """The organisation's saved reports, newest first."""
    async with db_of(request).transaction(claims_of(principal)) as tx:
        rows, rest = await turn(lambda n, o: repo.page(tx, n, decode(cursor), o), page, limit, "created_at")
    return CursorPage(items=[schemas.SavedReportSummary.model_validate(r) for r in rows], **rest)


@router.get("/{report_id}", response_model=schemas.SavedReport, operation_id="analytics_report")
async def report(report_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.SavedReport:
    async with db_of(request).transaction(claims_of(principal)) as tx:
        row = await repo.get(tx, report_id)
    if row is None:
        raise Problem(404, "not_found", "No such report")
    return schemas.SavedReport.model_validate(row)


@router.delete("/{report_id}", status_code=204, operation_id="analytics_delete_report")
async def delete(report_id: uuid.UUID, request: Request, principal: Principal = Manager) -> None:
    async with db_of(request).transaction(claims_of(principal)) as tx:
        if not await repo.delete(tx, report_id):
            raise Problem(404, "not_found", "No such report")


@router.get("/{report_id}/decisions", response_model=CursorPage[schemas.LoggedDecision],
            operation_id="analytics_report_decisions")
async def decisions(report_id: uuid.UUID, request: Request, principal: Principal = Manager,
                    cursor: str | None = None,
                    limit: int = Query(100, ge=1, le=500)) -> CursorPage[schemas.LoggedDecision]:
    """Every decision in the report's period and listings, oldest first. Read now, not saved with the report, so a
    candidate who deleted their account is gone from it."""
    async with db_of(request).transaction(claims_of(principal)) as tx:
        row = await repo.get(tx, report_id)
        if row is None:
            raise Problem(404, "not_found", "No such report")
        since = datetime.combine(row["start_day"], time.min, metrics.IST)
        until = datetime.combine(row["end_day"] + timedelta(days=1), time.min, metrics.IST)
        rows = await repo.decisions(tx, since=since, until=until, listing_ids=row["listing_ids"], limit=limit + 1,
                                    after=decode(cursor))
    page, after = cut(rows, limit, "decided_at")
    return CursorPage(items=[schemas.LoggedDecision.model_validate(r) for r in page], next_cursor=after)
