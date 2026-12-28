"""The read models against a hand-computed listing: five candidates, three scored nodes, events delivered out of
order and twice, then the manager's analytics, the overview, workspace isolation and the admin's AI cost."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_testing import rls_gaps

from app.config import Settings
from app.domain import clients
from tests.conftest import URLS, FakeServices, admin_service, auth, deliver

T0 = datetime(2026, 1, 14, 4, 30, tzinfo=UTC)  # 10:00 IST
H = timedelta(hours=1)
D = timedelta(days=1)


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "analytics") == []


class Listing:
    def __init__(self, db: Database, ws: uuid.UUID) -> None:
        self.db, self.ws, self.id = db, ws, uuid.uuid4()
        self.apps: dict[str, dict[str, Any]] = {}

    async def publish(self) -> None:
        await deliver(self.db, "listing.published", {"listing_id": str(self.id), "version": 1}, self.ws, T0 - D)

    async def apply(self, name: str, at: datetime) -> str:
        a = {"application_id": str(uuid.uuid4()), "listing_id": str(self.id), "candidate_id": str(uuid.uuid4()),
             "resume_id": str(uuid.uuid4()), "pipeline_version": 1}
        self.apps[name] = a
        await deliver(self.db, "application.submitted", a, self.ws, at)
        return a["application_id"]

    def stage(self, name: str, node: str) -> dict[str, Any]:
        a = self.apps[name]
        return {"application_id": a["application_id"], "listing_id": a["listing_id"], "node_type": node}

    async def scored(self, name: str, node: str, score: float | None, at: datetime) -> None:
        data = self.stage(name, node) | ({"status": "scored", "score": score} if score is not None
                                         else {"status": "needs_review", "reason": "unreadable"})
        await deliver(self.db, "stage.scored", data, self.ws, at)

    async def decide(self, name: str, node: str, decision: str, by: str, rec: str | None, at: datetime) -> None:
        data = self.stage(name, node) | {"stage_run_id": str(uuid.uuid4()), "by": by, "recommendation": rec,
                                         "candidate_id": self.apps[name]["candidate_id"]}
        await deliver(self.db, f"stage.{decision}", data, self.ws, at)

    async def invite(self, name: str, node: str, at: datetime) -> None:
        data = self.stage(name, node) | {"stage_run_id": str(uuid.uuid4()),
                                         "candidate_id": self.apps[name]["candidate_id"]}
        await deliver(self.db, "stage.invited", data, self.ws, at)

    async def started(self, name: str, node: str, at: datetime, mode: str | None = None) -> None:
        data = self.stage(name, node) | {"stage_run_id": str(uuid.uuid4()), **({"mode": mode} if mode else {})}
        await deliver(self.db, "stage.started", data, self.ws, at)

    async def submitted(self, name: str, node: str, at: datetime, by: str = "candidate") -> None:
        data = self.stage(name, node) | {"stage_run_id": str(uuid.uuid4()), "by": by}
        await deliver(self.db, "stage.submitted", data, self.ws, at)


PIPELINE = [{"type": "resume_analysis", "threshold": 60}, {"type": "online_assessment", "threshold": 70},
            {"type": "ai_interview", "threshold": 60}, {"type": "outcome"}]


async def build_listing(db: Database, ws: uuid.UUID) -> Listing:
    L = Listing(db, ws)
    await L.publish()
    for name, at in (("a1", T0), ("a2", T0 + H), ("a3", T0 + D), ("a4", T0 + D + H), ("a5", T0 + 2 * D)):
        await L.apply(name, at)
    # Resume: four scored an hour after applying, one unreadable after two.
    await L.scored("a1", "resume_analysis", 80, T0 + H)
    await L.scored("a2", "resume_analysis", 40, T0 + 2 * H)
    await L.scored("a3", "resume_analysis", 70, T0 + D + H)
    await L.scored("a4", "resume_analysis", 90, T0 + D + 2 * H)
    await L.scored("a5", "resume_analysis", None, T0 + 2 * D + 2 * H)
    # Decisions: a1 advanced and a2 stopped as the AI recommended; a3 stopped against it; a4 auto-advanced.
    await L.decide("a1", "resume_analysis", "advanced", "manager", "advance", T0 + 5 * H)
    await L.decide("a2", "resume_analysis", "stopped", "manager", "stop", T0 + 5 * H)
    await L.decide("a3", "resume_analysis", "stopped", "manager", "advance", T0 + D + 5 * H)
    await L.decide("a4", "resume_analysis", "advanced", "auto", "advance", T0 + D + 2 * H)
    # a1's assessment: the score arrives before the invitation and the hand-in (events aren't ordered).
    await L.scored("a1", "online_assessment", 75, T0 + D + H)
    await L.invite("a1", "online_assessment", T0 + 5 * H)
    await L.started("a1", "online_assessment", T0 + D)
    await L.submitted("a1", "online_assessment", T0 + D + H)
    await L.decide("a1", "online_assessment", "advanced", "manager", "advance", T0 + 2 * D)
    await L.invite("a4", "online_assessment", T0 + D + 2 * H)
    await deliver(db, "application.withdrawn", {k: L.apps["a4"][k] for k in ("application_id", "listing_id",
                                                                             "candidate_id")}, ws, T0 + 2 * D)
    # a1's interview by voice: 20 minutes.
    await L.invite("a1", "ai_interview", T0 + 2 * D)
    await L.started("a1", "ai_interview", T0 + 3 * D, mode="voice")
    await L.submitted("a1", "ai_interview", T0 + 3 * D + timedelta(minutes=20))
    await L.scored("a1", "ai_interview", 65, T0 + 3 * D + timedelta(minutes=21))
    return L


@pytest.fixture
async def listing(db: Database, services: FakeServices) -> Listing:
    L = await build_listing(db, uuid.uuid4())
    services.pipelines[L.id] = PIPELINE
    a = L.apps
    services.rows = [
        {"listing_id": L.id, "application_id": a["a1"]["application_id"], "decision": "shortlist", "absolute": 72.5,
         "released": False},
        {"listing_id": L.id, "application_id": a["a2"]["application_id"], "decision": "not_selected", "absolute": 40,
         "released": False},
        {"listing_id": L.id, "application_id": a["a3"]["application_id"], "decision": "not_selected", "absolute": 70,
         "released": False},
        {"listing_id": L.id, "application_id": a["a4"]["application_id"], "decision": None, "absolute": 90,
         "released": False},
        {"listing_id": L.id, "application_id": a["a5"]["application_id"], "decision": "not_selected",
         "absolute": None, "released": False},
    ]
    return L


async def test_listing_analytics_match_the_hand_computed_numbers(client: AsyncClient, listing: Listing) -> None:
    r = await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("manager", listing.ws))
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["applicants"], body["withdrawn"], body["released"]) == (5, 1, 0)
    resume, oa, ai = body["nodes"]
    assert [n["node_type"] for n in body["nodes"]] == ["resume_analysis", "online_assessment", "ai_interview"]
    assert (resume["reached"], resume["completed"], resume["completion_rate"]) == (5, 5, 1.0)
    assert (resume["scored"], resume["needs_review"], resume["median_score"]) == (4, 1, 75.0)
    assert resume["at_or_above_threshold"] == 3
    assert [b["count"] for b in resume["histogram"]] == [0, 0, 0, 0, 1, 0, 0, 1, 1, 1]
    assert resume["histogram"][-1] == {"start": 90, "end": 100, "count": 1}
    assert (resume["advanced"], resume["stopped"], resume["pass_rate"]) == (2, 2, 0.5)
    assert (resume["team_decisions"], resume["agreed"]) == (3, 2)  # the auto-advance is left out
    assert resume["median_hours_to_complete"] == 1.0
    assert resume["median_hours_in_node"] == 4.5  # 5h, 4h, 5h and 1h (auto) after applying
    assert (oa["reached"], oa["completed"], oa["completion_rate"], oa["drop_off_rate"]) == (2, 1, 0.5, 0.5)
    assert (oa["threshold"], oa["at_or_above_threshold"], oa["median_hours_to_complete"]) == (70, 1, 20.0)
    assert (ai["reached"], ai["completed"], ai["median_score"]) == (1, 1, 65.0)
    assert body["agreement"] == {"team_decisions": 4, "agreed": 3, "rate": 0.75}
    assert [(s["label"], s["count"]) for s in body["funnel"]] == [
        ("Applied", 5), ("Completed resume analysis", 5), ("Reached online assessment", 2),
        ("Completed online assessment", 1), ("Reached AI interview", 1), ("Completed AI interview", 1),
        ("Shortlisted", 1)]
    out = body["outcome"]
    assert (out["candidates"], out["shortlisted"], out["not_selected"], out["median_absolute"]) == (5, 1, 3, 71.2)
    per_day = {d["day"]: d["count"] for d in body["applications_per_day"]}
    assert per_day["2026-01-13"] == 0 and per_day["2026-01-14"] == 2 and per_day["2026-01-16"] == 1
    assert len(per_day) == 90  # from publishing, at most 90 days
    assert body["times"]["published_at"].startswith("2026-01-13")


async def test_a_repeated_event_changes_nothing(client: AsyncClient, db: Database, listing: Listing) -> None:
    before = (await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("manager", listing.ws))).json()
    # The same facts again, as new deliveries, and an older invitation: times keep their first value.
    await listing.scored("a1", "resume_analysis", 80, T0 + H)
    await listing.invite("a1", "online_assessment", T0 + 9 * H)
    await listing.decide("a2", "resume_analysis", "stopped", "manager", "stop", T0 + 9 * H)
    after = (await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("manager", listing.ws))).json()
    assert after == before


async def test_other_workspaces_and_candidates_see_nothing(client: AsyncClient, listing: Listing,
                                                           services: FakeServices) -> None:
    services.asked.clear()
    r = await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("manager", uuid.uuid4()))
    assert r.status_code == 200 and r.json()["applicants"] == 0 and r.json()["nodes"] == []
    assert services.asked == []  # a listing this workspace can't see is never looked up elsewhere
    r = await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("candidate"))
    assert r.status_code == 403
    assert (await client.get("/v1/analytics/overview", headers=auth("admin"))).status_code == 403


async def test_the_overview_rolls_up_every_listing(client: AsyncClient, db: Database, listing: Listing,
                                                   services: FakeServices) -> None:
    second = Listing(db, listing.ws)
    await second.publish()
    await second.apply("b1", datetime.now(UTC))
    await deliver(db, "listing.closed", {"listing_id": str(listing.id), "mode": "stop"}, listing.ws, T0 + 4 * D)
    await deliver(db, "outcome.released", {"listing_id": str(listing.id), "recipients": [
        {"application_id": a["application_id"], "candidate_id": a["candidate_id"]}
        for k, a in listing.apps.items() if k != "a4"]}, listing.ws, T0 + 5 * D)
    r = await client.get("/v1/analytics/overview?days=7", headers=auth("manager", listing.ws))
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["listings"], body["live"], body["applicants"]) == (2, 1, 6)
    assert (body["released"], body["in_pipeline"]) == (4, 1)  # a4 withdrew; b1 is still in
    assert body["median_days_to_release"] == 6.0
    assert body["agreement"]["rate"] == 0.75
    assert len(body["applications_per_day"]) == 7 and body["applicants_in_period"] == 1
    rows = {row["listing_id"]: row for row in body["rows"]}
    first = rows[str(listing.id)]
    assert (first["applicants"], first["withdrawn"], first["shortlisted"]) == (5, 1, 1)
    assert (first["furthest_node"], first["furthest_node_reached"]) == ("AI interview", 1)
    assert first["times"]["closed_at"] and first["times"]["released_at"]
    assert rows[str(second.id)]["shortlisted"] is None
    assert sorted(map(str, services.asked[-1])) == sorted([str(listing.id), str(second.id)])


async def test_admin_sees_ai_and_voice_cost_per_candidate(client: AsyncClient, db: Database, listing: Listing,
                                                          settings: Settings) -> None:
    now = datetime.now(UTC)
    a1 = listing.apps["a1"]["application_id"]
    await deliver(db, "ai.usage.recorded", {"service": "screening", "items": [
        {"task": "resume_analysis", "model": "openai/gpt-oss-120b", "calls": 1, "input_tokens": 1000,
         "output_tokens": 200}]}, listing.ws, now, subject=a1)
    await deliver(db, "ai.usage.recorded", {"service": "builder", "items": [
        {"task": "builder_agent", "model": "some/other-model", "calls": 2, "input_tokens": 10_000,
         "output_tokens": 1000}]}, listing.ws, now, subject=str(listing.id))
    assert (await client.get("/internal/ai-cost")).status_code == 401
    r = await client.get(f"/internal/ai-cost?workspace_id={listing.ws}", headers=admin_service(settings))
    assert r.status_code == 200, r.text
    body = r.json()
    [row] = body["listings"]
    assert row["listing_id"] == str(listing.id) and row["candidates"] == 5 and row["calls"] == 3
    assert row["ai_cost_inr"] == 0.3  # 0.02 (priced model) + 0.28 (default price)
    assert row["by_service"] == {"screening": 0.02, "builder": 0.28}
    assert (row["voice_minutes"], row["voice_cost_inr"]) == (20.0, 40.0)
    assert row["cost_per_candidate_inr"] == 8.06
    assert body["cost_per_candidate_inr"] == 8.06 and body["voice_price_inr_per_minute"] == 2.0
    # Voice minutes since a day, to set against the vendor's monthly limit.
    async def voice(since: datetime) -> float:
        r = await client.get("/internal/voice-minutes", params={"since": since.isoformat()},
                             headers=admin_service(settings))
        return r.json()["minutes"]

    assert await voice(now - timedelta(days=400)) >= 20 and await voice(now + timedelta(days=1)) == 0
    assert (await client.get("/internal/voice-minutes", params={"since": now.isoformat()})).status_code == 401
    # Managers never see cost.
    assert (await client.get("/internal/ai-cost", headers=auth("manager", listing.ws))).status_code in (401, 403)


async def test_a_deleted_candidate_leaves_the_counts(client: AsyncClient, db: Database, listing: Listing) -> None:
    await deliver(db, "user.deleted", {"user_id": listing.apps["a2"]["candidate_id"]}, None)
    body = (await client.get(f"/v1/analytics/listings/{listing.id}", headers=auth("manager", listing.ws))).json()
    assert body["applicants"] == 4 and body["nodes"][0]["stopped"] == 1


async def test_decisions_are_asked_for_in_batches(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[int] = []

    async def answer(*_: Any, json: dict[str, Any]) -> httpx.Response:
        asked.append(len(json["listing_ids"]))
        return httpx.Response(200 if len(asked) < 4 else 503, json={"rows": [{"n": len(asked)}]},
                              request=httpx.Request("POST", "http://outcome"))

    monkeypatch.setattr(clients, "call_internal", answer)
    services = clients.HttpServices(settings)
    assert await services.decisions([]) == [] and asked == []
    assert await services.decisions([uuid.uuid4() for _ in range(401)]) == [{"n": 1}, {"n": 2}, {"n": 3}]
    assert asked == [200, 200, 1]
    assert await services.decisions([uuid.uuid4()]) == []  # it didn't answer
