from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import rls_gaps

from app.config import Settings
from app.events.consumers import CONSUMERS
from tests.conftest import URLS, FakeServices, auth, builder_token, outcome_token


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "application") == []


def consent(settings: Settings) -> dict[str, Any]:
    return {"ai_processing": True, "version": settings.consent_version}


async def apply(client: AsyncClient, services: FakeServices, settings: Settings, *, listing=None,
                candidate: uuid.UUID | None = None, **fields: Any):
    candidate = candidate or uuid.uuid4()
    listing = listing or services.add_listing()
    resume = services.add_resume(candidate)
    body = {"listing_id": str(listing.id), "resume_id": str(resume.id), "consent": consent(settings)} | fields
    return await client.post("/v1/application/applications", json=body, headers=auth("candidate", candidate)), candidate


async def deliver(db: Database, type_: str, workspace_id: uuid.UUID, data: dict[str, Any]) -> None:
    env = Envelope.new(type=type_, source="screening", subject=data.get("application_id"), data=data,
                       workspace_id=workspace_id)
    for c in CONSUMERS:
        if c.event_type == type_:
            await handle(db, c, env)


async def scored(db: Database, listing, application_id: str, score: float | None, status: str = "scored") -> None:
    await deliver(db, "stage.scored", listing.workspace_id,
                  {"application_id": application_id, "listing_id": str(listing.id), "node_type": "resume_analysis",
                   "status": status, "score": score, "reason": None if status == "scored" else "unreadable"})


async def test_apply_records_consent_and_starts_resume_analysis(client: AsyncClient, services: FakeServices,
                                                                settings: Settings,
                                                                dispatcher: RecordingDispatcher) -> None:
    r, candidate = await apply(client, services, settings, current_ctc_lpa=1800000, expected_ctc_lpa=24,
                               notice_period_days=30, current_city="Pune")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["existing"] is False and body["current_stage"]["node_type"] == "resume_analysis"
    assert body["current_stage"]["status_text"] == "Under review"
    assert [s["state"] for s in body["stages"]] == ["review", "upcoming", "upcoming", "upcoming", "upcoming"]
    sent = [e for e in dispatcher.sent if e.type == "application.submitted"]
    assert len(sent) == 1 and sent[0].data["candidate_id"] == str(candidate)
    assert "asha" not in str(sent[0].data).lower()  # no personal data in events

    # Applying again shows the first application
    again, _ = await apply(client, services, settings, listing=services.listings[uuid.UUID(body["listing_id"])],
                           candidate=candidate)
    assert again.status_code == 200 and again.json()["existing"] is True and again.json()["id"] == body["id"]

    mine = (await client.get("/v1/application/applications/mine", headers=auth("candidate", candidate))).json()
    assert [a["id"] for a in mine["items"]] == [body["id"]] and mine["next_cursor"] is None


async def test_a_candidates_applications_page_and_can_be_asked_for_by_job(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database) -> None:
    candidate, url = uuid.uuid4(), "/v1/application/applications/mine"
    me = auth("candidate", candidate)
    made = {}
    for _ in range(3):
        listing = services.add_listing()
        r, _ = await apply(client, services, settings, listing=listing, candidate=candidate)
        made[str(listing.id)] = r.json()["id"]
    async with db.transaction(SYSTEM_CLAIMS) as tx:  # the same moment, so only the ID tells them apart
        await tx.execute("update applications set created_at = now() where candidate_id = :c", {"c": candidate})
    seen, cursor = [], ""
    for _ in made:
        page = (await client.get(url, params={"limit": 1, "cursor": cursor}, headers=me)).json()
        seen += [a["id"] for a in page["items"]]
        cursor = page["next_cursor"]
    assert sorted(seen) == sorted(made.values()) and cursor is None

    for listing_id, application_id in made.items():
        page = (await client.get(url, params={"listing_id": listing_id, "limit": 1}, headers=me)).json()
        assert [a["id"] for a in page["items"]] == [application_id] and page["next_cursor"] is None
    assert (await client.get(url, params={"listing_id": str(uuid.uuid4())}, headers=me)).json()["items"] == []
    assert (await client.get(url, params={"cursor": "abc"}, headers=me)).json()["code"] == "bad_cursor"


async def test_ctc_in_rupees_is_read_as_lakhs_and_shown_to_the_manager(client: AsyncClient, services: FakeServices,
                                                                       settings: Settings) -> None:
    listing = services.add_listing()
    r, _ = await apply(client, services, settings, listing=listing, current_ctc_lpa=1800000, expected_ctc_lpa=24)
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates",
                              headers=auth("manager", workspace_id=listing.workspace_id))).json()
    fields = board["items"][0]["fields"]
    assert float(fields["current_ctc_lpa"]) == 18.0 and float(fields["expected_ctc_lpa"]) == 24.0
    assert board["items"][0]["candidate_name"] == "Asha Rao"


async def test_apply_refusals(client: AsyncClient, services: FakeServices, settings: Settings) -> None:
    closed = services.add_listing(status="closed")
    r, _ = await apply(client, services, settings, listing=closed)
    assert r.status_code == 409 and r.json()["code"] == "listing_closed"
    draft = services.add_listing(status="draft")
    r, _ = await apply(client, services, settings, listing=draft)
    assert r.status_code == 404

    listing = services.add_listing()
    candidate = uuid.uuid4()
    bad = services.add_resume(candidate, status="rejected")
    r = await client.post("/v1/application/applications", headers=auth("candidate", candidate),
                          json={"listing_id": str(listing.id), "resume_id": str(bad.id), "consent": consent(settings)})
    assert r.status_code == 409 and "password" in r.json()["title"]
    # Someone else's resume
    other = services.add_resume(uuid.uuid4())
    r = await client.post("/v1/application/applications", headers=auth("candidate", candidate),
                          json={"listing_id": str(listing.id), "resume_id": str(other.id),
                                "consent": consent(settings)})
    assert r.status_code == 404
    # An old notice
    r = await client.post("/v1/application/applications", headers=auth("candidate", candidate),
                          json={"listing_id": str(listing.id), "resume_id": str(bad.id),
                                "consent": {"ai_processing": True, "version": "old"}})
    assert r.status_code == 409 and r.json()["code"] == "consent_outdated"
    # Consent is required
    r = await client.post("/v1/application/applications", headers=auth("candidate", candidate),
                          json={"listing_id": str(listing.id), "resume_id": str(bad.id),
                                "consent": {"ai_processing": False, "version": settings.consent_version}})
    assert r.status_code == 422
    # Managers don't apply
    r = await client.post("/v1/application/applications", headers=auth("manager", workspace_id=uuid.uuid4()),
                          json={})
    assert r.status_code == 403


async def test_applicant_cap_holds_under_concurrency(client: AsyncClient, services: FakeServices,
                                                     settings: Settings) -> None:
    listing = services.add_listing()  # the test cap is 3
    results = await asyncio.gather(*(apply(client, services, settings, listing=listing) for _ in range(6)))
    codes = sorted(r.status_code for r, _ in results)
    assert codes == [201, 201, 201, 409, 409, 409]
    assert {r.json()["code"] for r, _ in results if r.status_code == 409} == {"applications_closed"}


async def test_score_recommends_and_manager_advances_or_stops(client: AsyncClient, services: FakeServices,
                                                              settings: Settings, db: Database,
                                                              dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing(threshold=60)
    manager = auth("manager", workspace_id=listing.workspace_id)
    (a, ca), (b, cb) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    a_id, b_id = a.json()["id"], b.json()["id"]
    await scored(db, listing, a_id, 78.5)
    await scored(db, listing, b_id, 41)
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()
    by_id = {r["application_id"]: r for r in board["items"]}
    assert by_id[a_id]["current"]["recommendation"] == "advance" and by_id[a_id]["resume_score"] == 78.5
    assert by_id[b_id]["current"]["recommendation"] == "stop"
    # A repeated or late event changes nothing
    await scored(db, listing, a_id, 10)
    assert (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()[
        "items"][0]["resume_score"] in (78.5, 41.0)

    dispatcher.sent.clear()
    r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                          json={"action": "advance", "all_recommended": True, "note": "Strong on the core skills"})
    assert r.json() == {"changed": [a_id], "skipped": []}
    # Every decision says why.
    for note in ({}, {"note": "   "}, {"note": "ok"}):
        r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                              json={"action": "stop", "application_ids": [b_id]} | note)
        assert r.status_code == 422
    types = sorted(e.type for e in dispatcher.sent)
    assert types == ["stage.advanced", "stage.invited"]
    invited = next(e for e in dispatcher.sent if e.type == "stage.invited")
    assert invited.data["node_type"] == "take_home" and invited.data["deadline"]
    # Analytics measures agreement from what the AI recommended when the team decided.
    assert next(e for e in dispatcher.sent if e.type == "stage.advanced").data["recommendation"] == "advance"

    r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                          json={"action": "stop", "application_ids": [b_id], "note": "Not enough Python"})
    assert r.json()["changed"] == [b_id]
    assert next(e for e in dispatcher.sent if e.type == "stage.stopped").data["recommendation"] == "stop"
    # The candidate sees "Under review", not the stop, and never a score
    b_view = (await client.get(f"/v1/application/applications/mine/{b_id}", headers=auth("candidate", cb))).json()
    assert b_view["current_stage"]["status_text"] == "Under review" and "score" not in str(b_view)
    a_view = (await client.get(f"/v1/application/applications/mine/{a_id}", headers=auth("candidate", ca))).json()
    assert a_view["current_stage"]["node_type"] == "take_home" and a_view["current_stage"]["state"] == "action"

    # Advancing again skips with a reason; stop needs names
    r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                          json={"action": "advance", "application_ids": [a_id], "note": "Strong on the core skills"})
    assert r.json()["skipped"][0]["reason"].startswith("Not scored yet")
    r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                          json={"action": "stop", "all_recommended": True, "note": "Strong on the core skills"})
    assert r.status_code == 400

    detail = (await client.get(f"/v1/application/applications/{b_id}", headers=manager)).json()
    assert [h["to_status"] for h in detail["history"]] == ["submitted", "scored", "stopped"]
    assert detail["history"][-1]["note"] == "Not enough Python"


async def test_auto_advance_only_above_threshold(client: AsyncClient, services: FakeServices, settings: Settings,
                                                 db: Database) -> None:
    listing = services.add_listing(auto_advance=True, threshold=70)
    (hi, _), (lo, _) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    await scored(db, listing, hi.json()["id"], 90)
    await scored(db, listing, lo.json()["id"], 50)
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates",
                              headers=auth("manager", workspace_id=listing.workspace_id))).json()
    stage = {r["application_id"]: r["current"]["node_type"] for r in board["items"]}
    assert stage == {hi.json()["id"]: "take_home", lo.json()["id"]: "resume_analysis"}


async def test_unscorable_resume_fails_and_the_manager_scores_it(client: AsyncClient, services: FakeServices,
                                                                 settings: Settings, db: Database) -> None:
    listing = services.add_listing()
    manager = auth("manager", workspace_id=listing.workspace_id)
    r, _ = await apply(client, services, settings, listing=listing)
    app_id = r.json()["id"]
    await scored(db, listing, app_id, None, status="needs_review")
    row = (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()["items"][0]
    assert row["current"]["status"] == "failed" and row["current"]["reason"] == "unreadable"
    r = await client.post(f"/v1/application/stage-runs/{row['current']['id']}/override", headers=manager,
                          json={"score": 72, "note": "Read the resume myself: strong payments work"})
    assert r.status_code == 200, r.text
    cur = r.json()["current"]
    assert cur["status"] == "scored" and cur["score"] == 72 and cur["ai_score"] is None
    assert cur["recommendation"] == "advance" and "strong payments" in cur["override_note"]


async def test_other_candidates_and_workspaces_see_nothing(client: AsyncClient, services: FakeServices,
                                                           settings: Settings) -> None:
    listing = services.add_listing()
    r, candidate = await apply(client, services, settings, listing=listing)
    app_id = r.json()["id"]
    # Another candidate and another workspace see nothing
    assert (await client.get(f"/v1/application/applications/mine/{app_id}",
                             headers=auth("candidate"))).status_code == 404
    other = await client.get(f"/v1/application/listings/{listing.id}/candidates",
                             headers=auth("manager", workspace_id=uuid.uuid4()))
    assert other.json()["items"] == []
    assert (await client.get(f"/v1/application/applications/{app_id}",
                             headers=auth("manager", workspace_id=uuid.uuid4()))).status_code == 404
    # There's no withdrawing one application: consent ends with the account.
    r = await client.post(f"/v1/application/applications/mine/{app_id}/withdraw",
                          headers=auth("candidate", candidate))
    assert r.status_code == 404


async def test_account_deletion_withdraws_and_anonymises(client: AsyncClient, services: FakeServices,
                                                         settings: Settings, db: Database,
                                                         dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing()
    r, candidate = await apply(client, services, settings, listing=listing, current_city="Pune")
    await deliver(db, "user.deleted", listing.workspace_id, {"user_id": str(candidate)})
    row = (await client.get(f"/v1/application/listings/{listing.id}/candidates",
                            headers=auth("manager", workspace_id=listing.workspace_id))).json()["items"][0]
    assert row["status"] == "withdrawn" and row["candidate_name"] == "" and row["fields"]["current_city"] == ""
    assert any(e.type == "application.withdrawn" for e in dispatcher.sent)
    detail = (await client.get(f"/v1/application/applications/{r.json()['id']}",
                               headers=auth("manager", workspace_id=listing.workspace_id))).json()
    assert detail["consents"][0]["withdrawn_at"] is not None


async def test_plan_service_admits_and_a_failed_apply_gives_the_place_back(
        client: AsyncClient, services: FakeServices, settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.repo import applications as repo_mod

    listing = services.add_listing()
    services.plan_places = {listing.id: 2}
    (a, _), (b, cand_b) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    assert (a.status_code, b.status_code) == (201, 201)
    full, _ = await apply(client, services, settings, listing=listing)
    assert full.status_code == 409 and full.json()["code"] == "applications_closed"
    # The same candidate again: the existing application, no new place used
    again, _ = await apply(client, services, settings, listing=listing, candidate=cand_b)
    assert again.status_code == 200 and again.json()["existing"] is True

    other = services.add_listing()
    services.plan_places[other.id] = 1

    async def boom(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError("database went away")

    with monkeypatch.context() as m:
        m.setattr(repo_mod, "add_consent", boom)
        with pytest.raises(RuntimeError):
            await apply(client, services, settings, listing=other)
    assert len(services.released) == 1 and services.plan_places[other.id] == 1
    ok, _ = await apply(client, services, settings, listing=other)
    assert ok.status_code == 201


async def test_hidden_listing_takes_no_applications(client: AsyncClient, services: FakeServices,
                                                    settings: Settings) -> None:
    import dataclasses

    listing = services.add_listing()
    services.listings[listing.id] = dataclasses.replace(listing, hidden=True)
    r, _ = await apply(client, services, settings, listing=listing)
    assert r.status_code == 409 and r.json()["code"] == "listing_closed"


async def test_applying_is_rate_limited_per_candidate(client: AsyncClient, services: FakeServices,
                                                      settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    candidate = uuid.uuid4()
    codes = []
    for _ in range(settings.applies_per_hour + 1):
        r, _ = await apply(client, services, settings, candidate=candidate)
        codes.append(r.status_code)
    assert codes[-1] == 429 and set(codes[:-1]) == {201}
    r, _ = await apply(client, services, settings, candidate=candidate)
    assert r.json()["code"] == "rate_limited" and r.json()["retry_after"] > 0


async def test_online_assessment_start_submit_and_score_move_the_stage(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database,
        dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing(drop=("take_home",))
    manager = auth("manager", workspace_id=listing.workspace_id)
    r, candidate = await apply(client, services, settings, listing=listing)
    app_id = r.json()["id"]
    await scored(db, listing, app_id, 80)
    dispatcher.sent.clear()
    await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [app_id], "note": "Strong on the core skills"})
    invited = next(e for e in dispatcher.sent if e.type == "stage.invited")
    assert invited.data["node_type"] == "online_assessment" and invited.data["pipeline_version"] == 1
    assert invited.data["deadline"]  # the window to start (3 days by default)
    oa = {"stage_run_id": invited.data["stage_run_id"], "application_id": app_id, "listing_id": str(listing.id),
          "node_type": "online_assessment"}

    await deliver(db, "stage.started", listing.workspace_id, oa)
    mine = f"/v1/application/applications/mine/{app_id}"
    view = (await client.get(mine, headers=auth("candidate", candidate))).json()
    assert view["current_stage"]["status_text"] == "In progress"
    await deliver(db, "stage.submitted", listing.workspace_id, oa | {"by": "timeout"})
    view = (await client.get(mine, headers=auth("candidate", candidate))).json()
    assert view["current_stage"]["status_text"] == "Under review"
    # A late start changes nothing.
    await deliver(db, "stage.started", listing.workspace_id, oa)
    await deliver(db, "stage.scored", listing.workspace_id, oa | {"status": "scored", "score": 72.5})

    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()
    cur = board["items"][0]["current"]
    assert (cur["node_type"], cur["status"], cur["score"], cur["recommendation"]) == (
        "online_assessment", "scored", 72.5, "advance")
    detail = (await client.get(f"/v1/application/applications/{app_id}", headers=manager)).json()
    oa_history = [h for h in detail["history"] if h["to_status"] in ("in_progress", "submitted")]
    assert [h["to_status"] for h in oa_history][-2:] == ["in_progress", "submitted"]
    assert oa_history[-1]["note"] == "Time ran out: the saved answers were submitted"


async def test_an_invite_past_its_deadline_is_marked_missed(client: AsyncClient, services: FakeServices,
                                                            settings: Settings, db: Database) -> None:
    listing = services.add_listing(drop=("take_home",))
    manager = auth("manager", workspace_id=listing.workspace_id)
    r, candidate = await apply(client, services, settings, listing=listing)
    app_id = r.json()["id"]
    await scored(db, listing, app_id, 80)
    await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [app_id], "note": "Strong on the core skills"})
    async with db.transaction() as tx:
        await tx.execute("update stage_runs set deadline = now() - interval '1 minute' "
                         "where application_id = :a and node_type = 'online_assessment'", {"a": uuid.UUID(app_id)})
    out = await client._transport.app.state.mark_missed()  # type: ignore[attr-defined]
    assert out["missed"] == 1
    view = (await client.get(f"/v1/application/applications/mine/{app_id}",
                             headers=auth("candidate", candidate))).json()
    assert view["current_stage"]["status_text"] == "Deadline passed"
    assert (await client._transport.app.state.mark_missed())["missed"] == 0  # type: ignore[attr-defined]


async def test_a_missed_take_home_gets_one_extension(client: AsyncClient, services: FakeServices, settings: Settings,
                                                     db: Database, dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing()
    manager = auth("manager", workspace_id=listing.workspace_id)
    r, candidate = await apply(client, services, settings, listing=listing)
    app_id = r.json()["id"]
    await scored(db, listing, app_id, 80)
    await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [app_id], "note": "Strong on the core skills"})
    async with db.transaction() as tx:
        await tx.execute("update stage_runs set deadline = now() - interval '1 minute' "
                         "where application_id = :a and node_type = 'take_home'", {"a": uuid.UUID(app_id)})
    await client._transport.app.state.mark_missed()  # type: ignore[attr-defined]
    detail = (await client.get(f"/v1/application/applications/{app_id}", headers=manager)).json()
    run = next(s for s in detail["stages"] if s["node_type"] == "take_home")
    assert run["status"] == "missed" and run["extendable"]

    dispatcher.sent.clear()
    r = await client.post(f"/v1/application/stage-runs/{run['id']}/extend", headers=manager,
                          json={"days": 3, "note": "Asked for more time after a family emergency"})
    assert r.status_code == 200, r.text
    run = next(s for s in r.json()["stages"] if s["node_type"] == "take_home")
    assert run["status"] == "invited" and run["extensions"] == 1 and not run["extendable"]
    ext = next(e for e in dispatcher.sent if e.type == "stage.extended")
    assert ext.data["node_type"] == "take_home" and ext.data["candidate_id"] == str(candidate)
    assert r.json()["history"][-1]["note"].startswith("Deadline extended by 3 days")
    view = (await client.get(f"/v1/application/applications/mine/{app_id}",
                             headers=auth("candidate", candidate))).json()
    assert view["current_stage"]["status_text"] == "Action required"

    again = await client.post(f"/v1/application/stage-runs/{run['id']}/extend", headers=manager, json={"days": 1})
    assert again.status_code == 409 and again.json()["code"] == "already_extended"
    # Only take-homes have deadlines a manager can move.
    resume = next(s for s in r.json()["stages"] if s["node_type"] == "resume_analysis")
    r = await client.post(f"/v1/application/stage-runs/{resume['id']}/extend", headers=manager, json={"days": 1})
    assert r.status_code == 409 and r.json()["code"] == "not_extendable"


async def test_snapshot_is_for_the_builder_and_keeps_to_the_workspace(client: AsyncClient, services: FakeServices,
                                                                      settings: Settings, db: Database) -> None:
    listing = services.add_listing(threshold=60)
    (a, _), (b, _) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    await scored(db, listing, a.json()["id"], 72)
    url = f"/internal/listings/{listing.id}/snapshot"
    r = await client.get(url, params={"workspace_id": str(listing.workspace_id)}, headers=builder_token(settings))
    assert r.status_code == 200, r.text
    rows = {row["application_id"]: row for row in r.json()["rows"]}
    assert set(rows) == {a.json()["id"], b.json()["id"]}
    assert [s["score"] for s in rows[a.json()["id"]]["stages"]] == [72]
    other = await client.get(url, params={"workspace_id": str(uuid.uuid4())}, headers=builder_token(settings))
    assert other.json()["rows"] == []
    manager = auth("manager", workspace_id=listing.workspace_id)
    assert (await client.get(url, params={"workspace_id": str(listing.workspace_id)}, headers=manager)).status_code in (
        401, 403)
    # One candidate's record, for an exported report: the page the team sees, and only their workspace's.
    record, outcome = f"/internal/applications/{a.json()['id']}/record", outcome_token(settings)
    r = await client.get(record, params={"workspace_id": str(listing.workspace_id)}, headers=outcome)
    assert r.json()["listing_title"] and r.json()["history"]
    r = await client.get(record, params={"workspace_id": str(uuid.uuid4())}, headers=outcome)
    assert r.status_code == 404


# ---- closing a listing (Phase 7) ------------------------------------------------------------------


async def closed(db: Database, listing, mode: str, cutoff: str | None = None) -> None:
    await deliver(db, "listing.closed", listing.workspace_id,
                  {"listing_id": str(listing.id), "mode": mode, "cutoff_at": cutoff})


def settled_events(dispatcher: RecordingDispatcher) -> list[Any]:
    return [e for e in dispatcher.sent if e.type == "applications.settled"]


async def test_stop_now_stops_whoever_hasnt_started_and_settles(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database,
        dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing(drop=("take_home",))
    manager = auth("manager", workspace_id=listing.workspace_id)
    (a, cand_a), (b, _), (c, _) = [await apply(client, services, settings, listing=listing) for _ in range(3)]
    a_id, b_id, c_id = a.json()["id"], b.json()["id"], c.json()["id"]
    for app_id, s in ((a_id, 80), (b_id, 75), (c_id, 40)):
        await scored(db, listing, app_id, s)
    await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [a_id, b_id], "note": "Strong on the core skills"})
    invites = {e.data["application_id"]: e.data for e in dispatcher.sent if e.type == "stage.invited"}
    # b is in the assessment right now; a hasn't started it.
    oa_b = {"stage_run_id": invites[b_id]["stage_run_id"], "application_id": b_id, "listing_id": str(listing.id),
            "node_type": "online_assessment"}
    await deliver(db, "stage.started", listing.workspace_id, oa_b)

    await closed(db, listing, "stop")
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()
    rows = {r["application_id"]: r for r in board["items"]}
    assert rows[a_id]["current"]["status"] == "stopped"
    assert rows[b_id]["current"]["status"] == "in_progress"  # a timed stage under way finishes
    assert rows[c_id]["current"]["status"] == "scored"  # waiting for a decision: settled as it is
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates/summary", headers=manager)).json()
    assert board["closure"]["mode"] == "stop" and board["closure"]["open_runs"] == 1
    assert board["closure"]["settled_at"] is None and settled_events(dispatcher) == []
    detail = (await client.get(f"/v1/application/applications/{a_id}", headers=manager)).json()
    assert detail["history"][-1]["note"] == "Not completed: the listing closed"

    # The candidate still reads "Under review": a stop isn't shown until outcomes are released.
    view = (await client.get(f"/v1/application/applications/mine/{a_id}", headers=auth("candidate", cand_a))).json()
    assert view["current_stage"]["status_text"] == "Under review" and view["outcome_released"] is False

    # The board's decisions are over.
    r = await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                          json={"action": "advance", "application_ids": [c_id], "note": "Strong on the core skills"})
    assert r.status_code == 409 and r.json()["code"] == "listing_closed"

    # b hands in; settles only once the score is in.
    await deliver(db, "stage.submitted", listing.workspace_id, oa_b | {"by": "candidate"})
    assert settled_events(dispatcher) == []
    await deliver(db, "stage.scored", listing.workspace_id, oa_b | {"status": "scored", "score": 70})
    [event] = settled_events(dispatcher)
    assert event.data == {"listing_id": str(listing.id), "applications": 3}
    # Settles once.
    await closed(db, listing, "stop")
    assert (await client._transport.app.state.sweep_closures())["settled"] == 0  # type: ignore[attr-defined]
    assert len(settled_events(dispatcher)) == 1


async def test_wait_until_the_cutoff_then_the_cron_stops_the_rest(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database,
        dispatcher: RecordingDispatcher) -> None:
    listing = services.add_listing(auto_advance=True, threshold=50, drop=("take_home",))
    manager = auth("manager", workspace_id=listing.workspace_id)
    (a, _), (b, _) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    await scored(db, listing, a.json()["id"], 80)  # auto-advanced to the assessment
    await closed(db, listing, "wait", "2099-01-01T00:00:00+00:00")
    # b is still being scored; after the close, auto-advance no longer invites anyone.
    await scored(db, listing, b.json()["id"], 90)
    board = (await client.get(f"/v1/application/listings/{listing.id}/candidates", headers=manager)).json()
    rows = {r["application_id"]: r for r in board["items"]}
    assert rows[b.json()["id"]]["current"]["node_type"] == "resume_analysis"
    assert rows[a.json()["id"]]["current"]["status"] == "invited"
    assert settled_events(dispatcher) == []

    async with db.transaction() as tx:
        await tx.execute("update closures set cutoff_at = now() - interval '1 minute' where job_id = :j",
                         {"j": listing.id})
    out = await client._transport.app.state.sweep_closures()  # type: ignore[attr-defined]
    assert out == {"stopped": 1, "settled": 1}
    detail = (await client.get(f"/v1/application/applications/{a.json()['id']}", headers=manager)).json()
    assert detail["history"][-1]["note"] == "Not completed by the listing's cut-off"
    assert len(settled_events(dispatcher)) == 1


async def test_a_listing_with_no_one_left_settles_at_once_and_release_shows_the_decision(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database,
        dispatcher: RecordingDispatcher) -> None:
    empty = services.add_listing()
    await closed(db, empty, "wait", "2099-01-01T00:00:00+00:00")
    assert settled_events(dispatcher)[-1].data == {"listing_id": str(empty.id), "applications": 0}

    listing = services.add_listing(drop=("take_home", "online_assessment", "ai_interview"))
    manager = auth("manager", workspace_id=listing.workspace_id)
    (a, cand_a), (b, cand_b) = [await apply(client, services, settings, listing=listing) for _ in range(2)]
    for r in (a, b):
        await scored(db, listing, r.json()["id"], 80)
    await client.post(f"/v1/application/listings/{listing.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [a.json()["id"]]})
    await closed(db, listing, "stop")
    assert settled_events(dispatcher)[-1].data["listing_id"] == str(listing.id)

    await deliver(db, "outcome.released", listing.workspace_id, {"listing_id": str(listing.id), "recipients": []})
    view_a = (await client.get(f"/v1/application/applications/mine/{a.json()['id']}",
                               headers=auth("candidate", cand_a))).json()
    assert view_a["outcome_released"] is True
    assert view_a["current_stage"] == {"node_type": "outcome", "label": "Outcome", "state": "done",
                                       "status_text": "Decision released", "deadline": None, "minutes": None}
    view_b = (await client.get(f"/v1/application/applications/mine/{b.json()['id']}",
                               headers=auth("candidate", cand_b))).json()
    assert [s["status_text"] for s in view_b["stages"]] == ["Ended here", "Decision released"]


async def test_outcome_service_reads_the_snapshot(client: AsyncClient, services: FakeServices, settings: Settings,
                                                  db: Database) -> None:
    listing = services.add_listing()
    a, _ = await apply(client, services, settings, listing=listing)
    headers = outcome_token(settings)
    r = await client.get(f"/internal/listings/{listing.id}/snapshot",
                         params={"workspace_id": str(listing.workspace_id)}, headers=headers)
    assert r.status_code == 200 and r.json()["rows"][0]["application_id"] == a.json()["id"]


async def test_overview_counts_who_waits_on_the_team(client: AsyncClient, services: FakeServices, settings: Settings,
                                                     db: Database) -> None:
    workspace = uuid.uuid4()
    manager = auth("manager", workspace_id=workspace)
    first, second = [services.add_listing(workspace_id=workspace, drop=("take_home", "online_assessment",
                                                                       "ai_interview")) for _ in range(2)]
    (a, _), (b, _), (c, _) = [await apply(client, services, settings, listing=first) for _ in range(3)]
    (d, _) = await apply(client, services, settings, listing=second)
    elsewhere = services.add_listing()
    (x, _) = await apply(client, services, settings, listing=elsewhere)
    await scored(db, elsewhere, x.json()["id"], 90)

    async def overview() -> dict[str, dict[str, Any]]:
        rows = (await client.get("/v1/application/overview", headers=manager)).json()["items"]
        return {r["listing_id"]: r for r in rows}

    assert {k: (v["applicants"], v["waiting"], v["in_progress"]) for k, v in (await overview()).items()} == {
        str(first.id): (3, 0, 3), str(second.id): (1, 0, 1)}  # another workspace's listing isn't here

    await scored(db, first, a.json()["id"], 80)
    await scored(db, first, b.json()["id"], 40)
    await scored(db, first, c.json()["id"], None, status="needs_review")
    row = (await overview())[str(first.id)]
    assert (row["waiting"], row["recommended"], row["in_progress"]) == (3, 1, 0) and row["waiting_since"]

    await client.post(f"/v1/application/listings/{first.id}/decisions", headers=manager,
                      json={"action": "advance", "application_ids": [a.json()["id"]], "note": "Strong on the skills"})
    row = (await overview())[str(first.id)]
    assert (row["waiting"], row["recommended"], row["to_release"]) == (2, 0, 0)  # at the outcome: nothing to decide

    # Closed and settled: nobody waits on a stage any more, everyone waits on the release.
    await closed(db, first, "stop")
    row = (await overview())[str(first.id)]
    assert (row["waiting"], row["waiting_since"], row["to_release"]) == (0, None, 3) and row["closed_at"]
    await deliver(db, "outcome.released", workspace, {"listing_id": str(first.id), "recipients": []})
    assert (await overview())[str(first.id)]["to_release"] == 0

    r = await client.get("/v1/application/overview", headers=auth("candidate"))
    assert r.status_code == 403


async def test_candidates_see_how_long_a_stage_takes_and_when_to_expect_a_decision(
        client: AsyncClient, services: FakeServices, settings: Settings, db: Database) -> None:
    listing = services.add_listing()
    listing.definition["nodes"][1]["effort_hours"] = 4
    r, candidate = await apply(client, services, settings, listing=listing)
    me, manager = auth("candidate", candidate), auth("manager", workspace_id=listing.workspace_id)
    mine = f"/v1/application/applications/mine/{r.json()['id']}"
    url = f"/v1/application/listings/{listing.id}/reply-date"
    view = (await client.get(mine, headers=me)).json()
    assert [s["minutes"] for s in view["stages"]] == [None, 240, 30, 20, None] and view["reply_by"] is None

    day = datetime.now(UTC).date() + timedelta(days=10)
    assert (await client.put(url, headers=me, json={"reply_by": day.isoformat()})).status_code == 403
    past = await client.put(url, headers=manager, json={"reply_by": "2026-01-01"})
    assert past.status_code == 400 and past.json()["code"] == "date_passed"
    assert (await client.put(url, headers=manager, json={"reply_by": day.isoformat()})).status_code == 200
    assert (await client.get(mine, headers=me)).json()["reply_by"] == day.isoformat()
    listed = (await client.get("/v1/application/applications/mine", headers=me)).json()["items"]
    assert listed[0]["reply_by"] == day.isoformat()
    board = f"/v1/application/listings/{listing.id}/candidates/summary"
    assert (await client.get(board, headers=manager)).json()["reply_by"] == day.isoformat()

    # Another workspace naming the same listing changes nothing for its candidates.
    await client.put(url, headers=auth("manager", workspace_id=uuid.uuid4()),
                     json={"reply_by": (day + timedelta(days=90)).isoformat()})
    assert (await client.get(mine, headers=me)).json()["reply_by"] == day.isoformat()

    # Taken back, and gone once the outcome is out.
    await client.put(url, headers=manager, json={"reply_by": None})
    assert (await client.get(mine, headers=me)).json()["reply_by"] is None
    await client.put(url, headers=manager, json={"reply_by": day.isoformat()})
    await deliver(db, "outcome.released", listing.workspace_id, {"listing_id": str(listing.id), "recipients": []})
    assert (await client.get(mine, headers=me)).json()["reply_by"] is None
