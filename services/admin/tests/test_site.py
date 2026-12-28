"""Site visits: PostHog's figures are copied by day and shown beside our own enquiries and sign-ups."""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_events import EventBus
from hirevine_events.dispatcher import RecordingDispatcher

from app.api.site import INDIA
from app.config import Settings
from app.domain.site import SiteVisits
from app.events.consumers import CONSUMERS
from app.main import build_app
from tests.conftest import FakeDownstream, FakeWeb, auth

PATH = "/v1/admin/site"
ADMIN = SYSTEM_CLAIMS | {"role": "admin"}
ANSWER = "https://eu.posthog.com/api/projects/123/query/"

TODAY = datetime.now(INDIA).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())
LAST_WEEK = MONDAY - timedelta(days=5)


def results(*rows: tuple) -> dict:
    """Rows of (day, kind, name, count), as PostHog sends them."""
    return {"results": [[r[0].isoformat(), *r[1:]] for r in rows], "columns": ["day", "kind", "name", "n"]}


@pytest.fixture
async def site(settings: Settings, db: Database, dispatcher: RecordingDispatcher, down: FakeDownstream,
               web: FakeWeb) -> AsyncIterator[AsyncClient]:
    async with db.transaction(ADMIN) as tx:
        await tx.execute("delete from site_counts")
        await tx.execute("delete from vendor_readings where source = 'site'")
    async with db.transaction(SYSTEM_CLAIMS) as tx:  # an admin can't erase an enquiry
        await tx.execute("delete from enquiries")
    keyed = settings.model_copy(update={"posthog_project_id": "123", "posthog_api_key": "query-only"})
    app = build_app(keyed, db, EventBus(keyed, db, CONSUMERS, dispatcher=dispatcher), down,  # type: ignore[arg-type]
                    site_visits=SiteVisits(keyed, web))
    down.on("identity", "GET", "/internal/admin/sign-ups", {"items": [
        {"day": MONDAY.isoformat(), "role": "manager", "n": 2},
        {"day": LAST_WEEK.isoformat(), "role": "candidate", "n": 4}]})
    web.answers = {ANSWER: results(
        (MONDAY, "visits", "", 30), (LAST_WEEK, "visits", "", 12),
        (MONDAY, "source", "Organic Search", 20), (MONDAY, "source", "Direct", 10), (LAST_WEEK, "source", "Direct", 12),
        (MONDAY, "page", "/", 40), (MONDAY, "page", "/hiring-teams", 9),
        (MONDAY, "click", "contact_us_click", 3), (LAST_WEEK, "click", "sign_in_click", 5))}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def test_only_admins_see_it(client: AsyncClient) -> None:
    for role in ("manager", "candidate"):
        assert (await client.get(PATH, headers=auth(role, workspace_id=uuid.uuid4()))).status_code == 403


async def test_a_week_of_visits_beside_enquiries_and_sign_ups(site: AsyncClient, web: FakeWeb, db: Database) -> None:
    enquiry = {"name": "Asha", "email": "asha@example.com", "company": "Acme", "team_size": "1-10",
               "message": "We are hiring two engineers."}
    assert (await site.post("/v1/enquiries", json=enquiry)).is_success
    async with db.transaction(ADMIN) as tx:
        await tx.execute("update enquiries set created_at = :t", {
            "t": datetime(MONDAY.year, MONDAY.month, MONDAY.day, 1, tzinfo=INDIA)})
    r = await site.get(PATH, headers=auth())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == {"visits": 30, "enquiries": 1, "hiring_sign_ups": 2, "candidate_sign_ups": 0}
    assert body["before"] == {"visits": 12, "enquiries": 0, "hiring_sign_ups": 0, "candidate_sign_ups": 4}
    assert body["current"] and len(body["days"]) == TODAY.weekday() + 1 and body["days"][0]["visits"] == 30
    assert body["sources"] == [{"name": "Organic Search", "n": 20}, {"name": "Direct", "n": 10}]
    assert body["pages"][0] == {"name": "/", "n": 40}
    assert (body["contact_clicks"], body["sign_in_clicks"]) == (3, 0)
    assert body["missing_setting"] is None and body["error"] is None

    asked, = web.calls
    assert asked.headers["authorization"] == "Bearer query-only" and "query-only" not in r.text

    earlier = (await site.get(f"{PATH}?week={LAST_WEEK}", headers=auth())).json()
    assert earlier["total"]["visits"] == 12 and len(earlier["days"]) == 7 and not earlier["current"]
    assert earlier["sign_in_clicks"] == 5
    assert len(web.calls) == 1  # our copy answered


async def test_a_later_read_corrects_recent_days_and_a_failed_one_keeps_our_copy(
        site: AsyncClient, web: FakeWeb, db: Database) -> None:
    old = TODAY - timedelta(days=30)
    web.answers[ANSWER] = results((old, "visits", "", 7), (TODAY, "visits", "", 5))
    await site.get(PATH, headers=auth())

    async def age(checked: str) -> None:
        async with db.transaction(ADMIN) as tx:
            await tx.execute(f"update vendor_readings set checked_at = now() - interval '{checked}' "
                             "where source = 'site'")

    await age("7 hours")
    web.answers[ANSWER] = results((TODAY, "visits", "", 8))
    body = (await site.get(PATH, headers=auth())).json()
    assert body["days"][-1]["visits"] == 8
    since = TODAY - timedelta(days=3)
    assert json.loads(web.calls[-1].content)["query"]["query"].count(f"'{since} 00:00:00', 'Asia/Kolkata'") == 4
    assert (await site.get(f"{PATH}?week={old}", headers=auth())).json()["total"]["visits"] == 7

    await age("7 hours")
    web.answers[ANSWER] = 403
    body = (await site.get(PATH, headers=auth())).json()
    assert (body["error"], body["days"][-1]["visits"]) == ("The access key was refused", 8) and body["read_at"]


async def test_without_a_key_our_own_figures_still_show(
        client: AsyncClient, down: FakeDownstream, web: FakeWeb) -> None:
    down.on("identity", "GET", "/internal/admin/sign-ups",
            {"items": [{"day": MONDAY.isoformat(), "role": "manager", "n": 1}]})
    body = (await client.get(PATH, headers=auth())).json()
    assert body["missing_setting"] == "ADMIN_POSTHOG_API_KEY" and body["total"]["hiring_sign_ups"] == 1
    assert web.calls == []
