"""The Site visits page, under `/v1/admin/site`: a week of visits to the marketing site beside the enquiries and
sign-ups that followed. Days run midnight to midnight in India."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta, timezone

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal

from app.api import schemas
from app.api.routes import Admin, _db, _down
from app.domain.clients import items
from app.domain.site import SiteVisits
from app.domain.vendors import attempt
from app.repo import site as repo
from app.repo import vendors as readings

desk = APIRouter(prefix="/v1/admin/site", tags=["admin"])

# A fixed offset, because India has no daylight saving and a server may have no time zone data.
INDIA = timezone(timedelta(hours=5, minutes=30))
FRESH = timedelta(hours=6)
AFTER_AN_ERROR = timedelta(minutes=5)
# The first read goes back this far. Later ones start a few days before the last, because late visits still arrive.
FIRST_READ = timedelta(days=90)
CORRECTED = timedelta(days=3)


async def _refresh(request: Request, principal: Principal) -> dict:
    """Read PostHog again if our copy is old. A failed read keeps the copy and says why."""
    visits: SiteVisits = request.app.state.site_visits
    db, now = _db(request), datetime.now(UTC)
    async with db.transaction(principal.claims()) as tx:
        last = (await readings.readings(tx)).get("site") or {}
    if visits.missing or (last and now - last["checked_at"] < (AFTER_AN_ERROR if last["error"] else FRESH)):
        return last
    since = (last["read_at"] - CORRECTED if last.get("read_at") else now - FIRST_READ).astimezone(INDIA).date()
    _, counts, error = await attempt("site", visits.read(since))
    async with db.transaction(principal.claims()) as tx:
        if counts is not None:
            await repo.replace(tx, since, counts)
        await readings.save_reading(tx, "site", {} if counts is not None else None, error)
        return (await readings.readings(tx))["site"]


@desk.get("", response_model=schemas.AdminSiteWeek, operation_id="admin_site_week")
async def site_week(request: Request, week: date | None = Query(None, description="Any day of the week, Monday first"),
                    principal: Principal = Admin) -> schemas.AdminSiteWeek:
    last = await _refresh(request, principal)
    today = datetime.now(INDIA).date()
    day = min(week or today, today)
    monday = day - timedelta(days=day.weekday())
    sunday, before = monday + timedelta(days=6), monday - timedelta(days=7)
    joined = await _down(request).call("identity", "GET", f"/internal/admin/sign-ups?first={before}&last={sunday}")
    signed_up = {(date.fromisoformat(r["day"]), r["role"]): r["n"] for r in items(joined)}
    async with _db(request).transaction(principal.claims()) as tx:
        visits = await repo.by_day(tx, before, sunday)
        enquiries = await repo.enquiries_by_day(tx, before, sunday)
        sources, pages, clicks = [await repo.top(tx, k, monday, sunday) for k in ("source", "page", "click")]

    def on(d: date) -> schemas.AdminSiteDay:
        return schemas.AdminSiteDay(day=d, visits=visits.get(d, 0), enquiries=enquiries.get(d, 0),
                                    hiring_sign_ups=signed_up.get((d, "manager"), 0),
                                    candidate_sign_ups=signed_up.get((d, "candidate"), 0))

    def total(first: date) -> schemas.AdminSiteTotals:
        days = [on(first + timedelta(days=i)) for i in range(7)]
        return schemas.AdminSiteTotals(**{f: sum(getattr(d, f) for d in days)
                                          for f in schemas.AdminSiteTotals.model_fields})

    clicked = {c["name"]: c["n"] for c in clicks}
    return schemas.AdminSiteWeek(
        first=monday, last=sunday, current=sunday >= today, total=total(monday), before=total(before),
        days=[on(monday + timedelta(days=i)) for i in range((min(sunday, today) - monday).days + 1)],
        sources=[schemas.AdminSiteCount(**r) for r in sources], pages=[schemas.AdminSiteCount(**r) for r in pages],
        contact_clicks=clicked.get("contact_us_click", 0), sign_in_clicks=clicked.get("sign_in_click", 0),
        missing_setting=request.app.state.site_visits.missing, error=last.get("error"), read_at=last.get("read_at"))
