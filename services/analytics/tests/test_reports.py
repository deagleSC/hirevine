"""Organisation reports on the hand-computed listing from test_analytics: five applicants from 14 to 16 January 2026,
five decisions (one against the AI, one automatic) and a 20-minute voice interview."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from hirevine_core.db import Database

from app.domain import metrics, reports
from tests.conftest import FakeServices, auth, deliver
from tests.test_analytics import T0, D, Listing, listing  # noqa: F401 (listing is a fixture)

URL = "/v1/analytics/reports"
JAN = {"start": "2026-01-14", "end": "2026-01-18"}


async def generate(client: AsyncClient, ws: uuid.UUID, kind: str, **body: Any) -> dict[str, Any]:
    r = await client.post(URL, headers=auth("manager", ws), json=JAN | {"kind": kind} | body)
    assert r.status_code == 201, r.text
    return r.json()


def figures(report: dict[str, Any]) -> dict[str, tuple[Any, Any]]:
    return {f["key"]: (f["value"], f["previous"]) for f in report["content"]["figures"]}


def table(report: dict[str, Any], key: str) -> list[list[Any]]:
    [t] = [t for t in report["content"]["tables"] if t["key"] == key]
    assert all(len(row) == len(t["columns"]) for row in t["rows"])
    return t["rows"]


async def release(db: Database, listing: Listing, services: FakeServices, at: datetime) -> None:  # noqa: F811
    await deliver(db, "outcome.released", {"listing_id": str(listing.id), "recipients": [
        {"application_id": a["application_id"], "candidate_id": a["candidate_id"]}
        for k, a in listing.apps.items() if k != "a4"]}, listing.ws, at)
    services.rows = [r | {"released": True} for r in services.rows]


async def test_the_hiring_summary_counts_the_period_and_the_one_before(
        client: AsyncClient, db: Database, listing: Listing, services: FakeServices) -> None:  # noqa: F811
    await release(db, listing, services, T0 + 4 * D)
    report = await generate(client, listing.ws, "hiring_summary")
    f = figures(report)
    assert f["applications"] == (5, 0) and f["decisions"] == (5, 0)
    assert f["outcomes"] == (4, 0) and f["shortlisted"] == (1, 0)
    assert f["first_decision"] == (4.5, None)  # 5h, 4h, 5h and 1h
    assert f["to_outcome"] == (3.5, None)  # 4 days, 3.96, 3 and 2
    assert table(report, "listings") == [[str(listing.id), "Outcomes released", "2026-01-13", 5, 5, 4, 1]]
    assert [d["count"] for d in report["content"]["applications_per_day"]] == [2, 2, 1, 0, 0]
    assert report["content"]["funnel"][0]["count"] == 5
    assert report["content"]["funnel"][-1] == {"key": "shortlisted", "label": "Shortlisted", "count": 1}
    # The 15th against the 14th, in Indian time.
    f = figures(await generate(client, listing.ws, "hiring_summary", start="2026-01-15", end="2026-01-15"))
    assert f["applications"] == (2, 2) and f["decisions"] == (2, 2) and f["outcomes"] == (0, 0)


async def test_a_shortlist_is_never_saved_as_zero_because_outcome_was_down(
        client: AsyncClient, db: Database, listing: Listing, services: FakeServices) -> None:  # noqa: F811
    await release(db, listing, services, T0 + 4 * D)
    services.rows = []
    r = await client.post(URL, headers=auth("manager", listing.ws), json=JAN | {"kind": "hiring_summary"})
    assert (r.status_code, r.json()["code"]) == (503, "outcomes_unavailable")
    assert (await client.get(URL, headers=auth("manager", listing.ws))).json()["items"] == []


async def test_the_pipeline_report_shows_drop_off_and_who_is_waiting(
        client: AsyncClient, listing: Listing) -> None:  # noqa: F811
    report = await generate(client, listing.ws, "pipeline")
    f = figures(report)
    assert f["applicants"] == (5, None) and f["withdrawn"] == (1, None)
    assert f["completion"] == (0.875, None)  # 7 of 8
    assert f["team_wait"] == (4.0, None)  # 4h, 3h, 4h and 23h; the automatic one is left out
    assert f["waiting"] == (2, None)  # a5's unreadable resume and a1's interview
    resume, oa, ai = table(report, "stages")
    assert resume == ["Resume analysis", 5, 5, 1.0, 0, 0, 0.5, 1.0, 4.0, 1]
    assert oa == ["Online assessment", 2, 1, 0.5, 0, 0, 1.0, 20.0, 23.0, 0]
    assert (ai[0], ai[1], ai[-1]) == ("AI interview", 1, 1)
    assert table(report, "listings") == [[str(listing.id), 5, 1, 0.875, 4.0, 2]]


async def test_assessment_quality_compares_scores_with_decisions(
        client: AsyncClient, listing: Listing) -> None:  # noqa: F811
    report = await generate(client, listing.ws, "assessment_quality")
    f = figures(report)
    assert f["scored"] == (6, 0) and f["review"] == (1, 0) and f["review_rate"] == (0.143, None)
    assert f["agreement"] == (0.75, None)
    assert table(report, "stages")[0] == ["Resume analysis", 4, 1, 75.0, 62.5, 82.5, 85.0, 55.0, 3, 0.667]
    assert [(s["label"], s["scored"]) for s in report["content"]["scores"]] == [
        ("Resume analysis", 4), ("Online assessment", 1), ("AI interview", 1)]


async def test_the_ai_decision_record_and_its_log(
        client: AsyncClient, db: Database, listing: Listing) -> None:  # noqa: F811
    report = await generate(client, listing.ws, "ai_decisions")
    f = figures(report)
    assert f["decisions"] == (5, 0) and f["team"] == (0.8, None)
    assert f["auto_stopped"] == (0, 0) and f["overruled"] == (1, 0)
    assert table(report, "stages") == [["Resume analysis", 1, 1, 2, 0, 0, 1, 0],
                                       ["Online assessment", 1, 0, 0, 0, 0, 0, 0]]
    log, cursor = [], None
    while True:
        r = await client.get(f"{URL}/{report['id']}/decisions", headers=auth("manager", listing.ws),
                             params={"limit": 2, **({"cursor": cursor} if cursor else {})})
        assert r.status_code == 200, r.text
        log += r.json()["items"]
        cursor = r.json()["next_cursor"]
        if not cursor:
            break
    # a1 and a2 were decided at the same moment, so a page can end between them.
    assert len(log) == 5 and len({d["id"] for d in log}) == 5
    assert [d["decided_at"] for d in log] == sorted(d["decided_at"] for d in log)
    against = [d for d in log if (d["recommendation"] == "advance") != (d["decision"] == "advanced")]
    assert [(d["application_id"], d["score"], d["decided_by"]) for d in against] == [
        (listing.apps["a3"]["application_id"], 70.0, "manager")]
    # Someone who deletes their account leaves the log at once; the saved totals hold nobody's ID and stay.
    await deliver(db, "user.deleted", {"user_id": listing.apps["a3"]["candidate_id"]}, None)
    r = await client.get(f"{URL}/{report['id']}/decisions", headers=auth("manager", listing.ws))
    assert len(r.json()["items"]) == 4
    saved = await client.get(f"{URL}/{report['id']}", headers=auth("manager", listing.ws))
    assert saved.json() == report
    assert not any(a[k] in saved.text for a in listing.apps.values() for k in ("application_id", "candidate_id"))


async def test_usage_with_and_without_the_plan(
        client: AsyncClient, listing: Listing, services: FakeServices) -> None:  # noqa: F811
    report = await generate(client, listing.ws, "usage")
    f = figures(report)
    assert "allowance" not in f and f["published"] == (0, 1)  # published on the 13th
    assert f["scored"] == (6, 0) and f["interviews"] == (1, 0) and f["minutes"] == (20.0, 0)
    assert table(report, "listings") == [[str(listing.id), "Live", 5, 6, 1, 20.0]]
    assert "weren't available" in report["content"]["notes"][-1]
    services.plans[listing.ws] = {"listings_used": 1, "listings_quota": 2, "plan_name": "Free", "listings": [
        {"listing_id": str(listing.id), "applicants": 5, "cap": 200}]}
    report = await generate(client, listing.ws, "usage")
    assert figures(report)["allowance"] == (1, None)
    assert table(report, "listings") == [[str(listing.id), "Live", 5, 6, 1, 20.0, 5, 200]]


async def test_saved_reports_keep_their_numbers_and_stay_in_their_organisation(
        client: AsyncClient, listing: Listing) -> None:  # noqa: F811
    mine, other = auth("manager", listing.ws), auth("manager", uuid.uuid4())
    first = await generate(client, listing.ws, "pipeline")
    await listing.apply("late", T0 + 3 * D)
    second = await generate(client, listing.ws, "pipeline", listing_ids=[str(listing.id)])
    assert figures(first)["applicants"] == (5, None) and figures(second)["applicants"] == (6, None)
    assert (await client.get(f"{URL}/{first['id']}", headers=mine)).json() == first
    page = (await client.get(URL, headers=mine, params={"limit": 1})).json()
    assert [r["id"] for r in page["items"]] == [second["id"]] and "content" not in page["items"][0]
    page = (await client.get(URL, headers=mine, params={"cursor": page["next_cursor"]})).json()
    assert [r["id"] for r in page["items"]] == [first["id"]] and page["next_cursor"] is None

    assert (await client.get(URL, headers=other)).json()["items"] == []
    for method, path in (("GET", ""), ("GET", "/decisions"), ("DELETE", "")):
        assert (await client.request(method, f"{URL}/{first['id']}{path}", headers=other)).status_code == 404
    r = await client.post(URL, headers=other, json=JAN | {"kind": "pipeline", "listing_ids": [str(listing.id)]})
    assert (r.status_code, r.json()["code"]) == (404, "listing_not_found")
    assert (await client.get(URL, headers=auth("candidate"))).status_code == 403

    assert (await client.delete(f"{URL}/{first['id']}", headers=mine)).status_code == 204
    assert (await client.get(f"{URL}/{first['id']}", headers=mine)).status_code == 404


@pytest.mark.parametrize("period", [
    {"start": "2026-01-18", "end": "2026-01-14"}, {"start": "2025-01-01", "end": "2026-01-02"},
    {"end": (datetime.now(UTC) + timedelta(days=2)).date().isoformat()}])
async def test_a_period_that_makes_no_sense_is_refused(client: AsyncClient, period: dict[str, str]) -> None:
    r = await client.post(URL, headers=auth(), json=JAN | {"kind": "usage"} | period)
    assert r.status_code == 422


@pytest.mark.parametrize("kind", list(reports.BUILD))
async def test_an_organisation_with_nothing_yet_gets_an_empty_report(client: AsyncClient, kind: str) -> None:
    report = await generate(client, uuid.uuid4(), kind)
    assert all(t["rows"] == [] for t in report["content"]["tables"]) and report["content"]["funnel"] == []


def test_the_period_before_has_as_many_days() -> None:
    period = reports.Period(date(2026, 3, 1), date(2026, 3, 31))
    assert period.before() == reports.Period(date(2026, 1, 29), date(2026, 2, 28))
    # 20:00 UTC on 28 February is already 1 March in India.
    at = datetime(2026, 2, 28, 20, tzinfo=UTC)
    assert period.has(at) and not period.before().has(at) and metrics.IST.key == "Asia/Kolkata"
