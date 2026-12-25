"""Site visits: Google's figures are copied by day and shown beside our own enquiries and sign-ups."""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from datetime import date, datetime, timedelta
from urllib.parse import parse_qs

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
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
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PEM = KEY.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                        serialization.NoEncryption()).decode()
TOKEN = "https://oauth2.googleapis.com/token"
REPORT = "https://analyticsdata.googleapis.com/v1beta/properties/123:batchRunReports"

TODAY = datetime.now(INDIA).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())
LAST_WEEK = MONDAY - timedelta(days=5)


def report(*rows: tuple) -> dict:
    """Rows of (day, name..., count), as Google sends them."""
    if not rows:
        return {"kind": "analyticsData#runReport"}
    return {"rows": [{"dimensionValues": [{"value": f"{r[0]:%Y%m%d}"}, *({"value": v} for v in r[1:-1])],
                      "metricValues": [{"value": str(r[-1])}]} for r in rows]}


@pytest.fixture
async def site(settings: Settings, db: Database, dispatcher: RecordingDispatcher, down: FakeDownstream,
               web: FakeWeb) -> AsyncIterator[AsyncClient]:
    async with db.transaction(ADMIN) as tx:
        await tx.execute("delete from site_counts")
        await tx.execute("delete from vendor_readings where source = 'site'")
    async with db.transaction(SYSTEM_CLAIMS) as tx:  # an admin can't erase an enquiry
        await tx.execute("delete from enquiries")
    keyed = settings.model_copy(update={"ga_property_id": "123", "ga_credentials": json.dumps(
        {"client_email": "reader@example.iam.gserviceaccount.com", "private_key": PEM})})
    app = build_app(keyed, db, EventBus(keyed, db, CONSUMERS, dispatcher=dispatcher), down,  # type: ignore[arg-type]
                    site_visits=SiteVisits(keyed, web))
    down.on("identity", "GET", "/internal/admin/sign-ups", [
        {"day": MONDAY.isoformat(), "role": "manager", "n": 2},
        {"day": LAST_WEEK.isoformat(), "role": "candidate", "n": 4}])
    web.answers = {TOKEN: {"access_token": "short-lived"}, REPORT: {"reports": [
        report((MONDAY, 30), (LAST_WEEK, 12)),
        report((MONDAY, "Organic Search", 20), (MONDAY, "Direct", 10), (LAST_WEEK, "Direct", 12)),
        report((MONDAY, "/", 40), (MONDAY, "/hiring-teams", 9)),
        report((MONDAY, "contact_us_click", 3), (LAST_WEEK, "sign_in_click", 5))]}}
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

    # We sign for a token that can only read, and send Google nothing else.
    asked, reported = web.calls
    claim = jwt.decode(parse_qs(asked.content.decode())["assertion"][0], KEY.public_key(), ["RS256"], audience=TOKEN)
    assert claim["scope"].endswith("/analytics.readonly") and claim["exp"] - claim["iat"] <= 3600
    assert reported.headers["authorization"] == "Bearer short-lived"
    assert PEM not in r.text and "iam.gserviceaccount" not in r.text

    earlier = (await site.get(f"{PATH}?week={LAST_WEEK}", headers=auth())).json()
    assert earlier["total"]["visits"] == 12 and len(earlier["days"]) == 7 and not earlier["current"]
    assert earlier["sign_in_clicks"] == 5
    assert len(web.calls) == 2  # our copy answered


async def test_a_later_read_corrects_recent_days_and_a_failed_one_keeps_our_copy(
        site: AsyncClient, web: FakeWeb, db: Database) -> None:
    old = TODAY - timedelta(days=30)
    web.answers[REPORT]["reports"][0] = report((old, 7), (TODAY, 5))
    await site.get(PATH, headers=auth())

    async def age(checked: str) -> None:
        async with db.transaction(ADMIN) as tx:
            await tx.execute(f"update vendor_readings set checked_at = now() - interval '{checked}' "
                             "where source = 'site'")

    await age("7 hours")
    web.answers[REPORT]["reports"] = [report((TODAY, 8)), report(), report(), report()]
    body = (await site.get(PATH, headers=auth())).json()
    assert body["days"][-1]["visits"] == 8
    asked = date.fromisoformat(json.loads(web.calls[-1].content)["requests"][0]["dateRanges"][0]["startDate"])
    assert TODAY - asked <= timedelta(days=4)
    assert (await site.get(f"{PATH}?week={old}", headers=auth())).json()["total"]["visits"] == 7

    await age("7 hours")
    web.answers[REPORT] = 403
    body = (await site.get(PATH, headers=auth())).json()
    assert (body["error"], body["days"][-1]["visits"]) == ("It refused our key", 8) and body["read_at"]


async def test_without_a_key_our_own_figures_still_show(
        client: AsyncClient, down: FakeDownstream, web: FakeWeb) -> None:
    down.on("identity", "GET", "/internal/admin/sign-ups", [{"day": MONDAY.isoformat(), "role": "manager", "n": 1}])
    body = (await client.get(PATH, headers=auth())).json()
    assert body["missing_setting"] == "ADMIN_GA_PROPERTY_ID" and body["total"]["hiring_sign_ups"] == 1
    assert web.calls == []
