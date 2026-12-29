"""The admin API: role checks, changes through the owning service with an audit entry, moderation,
jobs across services and the append-only audit log."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient, Response

from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_testing import rls_gaps

from app.config import Settings
from app.domain import clients
from app.events.consumers import budget_exceeded, candidates_exported, cap_reached, organisation_changed
from tests.conftest import URLS, FakeDownstream, auth

NOW = datetime.now(UTC).isoformat()


def test_every_table_has_rls() -> None:
    assert rls_gaps(URLS["admin"], "admin") == []


def user_row(uid: uuid.UUID, **kw: Any) -> dict[str, Any]:
    return {"id": str(uid), "email": "asha@example.com", "display_name": "Asha", "role": "manager",
            "status": "active", "created_at": NOW, "workspace_id": None, "workspace_name": None} | kw


def ws_row(ws: uuid.UUID) -> dict[str, Any]:
    return {"id": str(ws), "name": "Acme", "created_at": NOW, "admin_id": None, "admin_email": "f@acme.in",
            "admin_name": "F", "admin_status": "active", "people": 1}


async def test_only_admins_reach_the_admin_api(client: AsyncClient) -> None:
    assert (await client.get("/v1/admin/audit")).status_code == 401
    for role in ("manager", "candidate"):
        assert (await client.get("/v1/admin/audit", headers=auth(role, workspace_id=uuid.uuid4()))).status_code == 403


async def test_grant_goes_through_plan_and_is_audited(client: AsyncClient, down: FakeDownstream) -> None:
    admin, ws = uuid.uuid4(), uuid.uuid4()
    down.on("identity", "GET", "/internal/admin/users/", user_row(admin, email="ops@hirevine.in", role="admin"))
    down.on("identity", "GET", "/internal/admin/workspaces/", ws_row(ws))
    down.on("plan", "POST", "/internal/grants", lambda p, j: {"id": str(uuid.uuid4()), "listings": j["listings"],
                                                              "source": "admin", "reason": j["reason"],
                                                              "actor_id": j["actor_id"], "created_at": NOW})
    r = await client.post(f"/v1/admin/workspaces/{ws}/grants", headers=auth(user_id=admin), json={"listings": 3})
    assert r.status_code == 422  # a reason is required
    r = await client.post(f"/v1/admin/workspaces/{ws}/grants", headers=auth(user_id=admin),
                          json={"listings": 3, "reason": "Pilot customer"})
    assert r.status_code == 200 and r.json()["listings"] == 3
    plan_call = next(c for c in down.calls if c[0] == "plan")
    assert plan_call[3] == {"workspace_id": str(ws), "listings": 3, "actor_id": str(admin), "reason": "Pilot customer"}
    log = (await client.get("/v1/admin/audit", headers=auth(user_id=admin))).json()["items"]
    entry = log[0]
    assert (entry["action"], entry["target_id"], entry["reason"], entry["actor_email"]) == (
        "plan.listings_granted", str(ws), "Pilot customer", "ops@hirevine.in")
    assert entry["detail"]["listings"] == 3 and entry["workspace_id"] == str(ws)


async def test_unknown_workspace_is_not_granted(client: AsyncClient, down: FakeDownstream) -> None:
    down.on("identity", "GET", "/internal/admin/workspaces/", Problem(404, "not_found", "No such workspace"))
    r = await client.post(f"/v1/admin/workspaces/{uuid.uuid4()}/grants", headers=auth(),
                          json={"listings": 3, "reason": "Pilot"})
    assert r.status_code == 404 and not [c for c in down.calls if c[0] == "plan"]


async def test_suspend_and_reinstate_are_audited_but_not_on_yourself(client: AsyncClient,
                                                                     down: FakeDownstream) -> None:
    admin, target = uuid.uuid4(), uuid.uuid4()
    down.on("identity", "GET", f"/internal/admin/users/{admin}", user_row(admin, role="admin"))
    down.on("identity", "POST", "/internal/admin/users/",
            lambda p, j: user_row(target, status=j["status"]))
    r = await client.post(f"/v1/admin/users/{target}/suspend", headers=auth(user_id=admin),
                          json={"reason": "Posting scam listings"})
    assert r.status_code == 200 and r.json()["status"] == "disabled"
    r = await client.post(f"/v1/admin/users/{target}/reinstate", headers=auth(user_id=admin),
                          json={"reason": "Verified the company"})
    assert r.json()["status"] == "active"
    actions = [e["action"] for e in (await client.get(f"/v1/admin/audit?target_id={target}",
                                                      headers=auth())).json()["items"]]
    assert actions == ["user.reinstated", "user.suspended"]
    r = await client.post(f"/v1/admin/users/{admin}/suspend", headers=auth(user_id=admin), json={"reason": "Oops"})
    assert r.status_code == 409 and r.json()["code"] == "own_account"


async def test_hide_listing_records_moderation_and_audit(client: AsyncClient, down: FakeDownstream,
                                                         db: Database) -> None:
    listing, ws = uuid.uuid4(), uuid.uuid4()
    down.on("listing", "POST", "/internal/admin/listings/", lambda p, j: {
        "id": str(listing), "workspace_id": str(ws), "title": "Data entry", "company": "Fast Cash", "location": "",
        "status": "published", "published_at": NOW, "created_at": NOW, "hidden": j["action"] == "hide",
        "hidden_at": NOW if j["action"] == "hide" else None,
        "hidden_reason": j["reason"] if j["action"] == "hide" else None})
    r = await client.post(f"/v1/admin/listings/{listing}/hide", headers=auth(), json={"reason": "Asks for a fee"})
    assert r.status_code == 200 and r.json()["hidden"] is True
    async with db.transaction() as tx:
        rows = await tx.fetch_all("select action, reason from moderation_actions where listing_id = :l",
                                  {"l": listing})
    assert rows == [{"action": "hide", "reason": "Asks for a fee"}]
    entry = (await client.get(f"/v1/admin/audit?target_id={listing}", headers=auth())).json()["items"][0]
    assert entry["action"] == "listing.hidden" and entry["detail"]["company"] == "Fast Cash"


async def test_jobs_page_lists_every_service_and_says_which_is_down(client: AsyncClient, down: FakeDownstream,
                                                                    db: Database) -> None:
    failure = {"id": str(uuid.uuid4()), "event_id": str(uuid.uuid4()), "consumer": "notify-stage-scored",
               "event_type": "stage.scored", "workspace_id": None, "error": "TimeoutError", "attempts": 5,
               "failed_at": NOW, "retried_at": None}
    down.on("listing", "GET", "/internal/jobs", {"service": "listing", "failed": 1, "outbox_unsent": 2,
                                                 "outbox_oldest": NOW, "outbox_last_error": "bus outage"})
    # plan is not faked: it is "down"
    jobs = {j["service"]: j for j in (await client.get("/v1/admin/jobs", headers=auth())).json()["items"]}
    assert set(jobs) == {"listing", "plan", "admin"}
    assert jobs["listing"]["reachable"] and jobs["listing"]["failed"] == 1
    assert jobs["plan"]["reachable"] is False and jobs["admin"]["reachable"] is True

    down.on("listing", "GET", "/internal/jobs/failures", {"items": [failure], "next_cursor": "next"})
    page = (await client.get("/v1/admin/jobs/listing/failures", params={"cursor": "a_b", "limit": 1},
                             headers=auth())).json()
    assert page["items"][0]["id"] == failure["id"] and page["next_cursor"] == "next"
    assert down.calls[-1][2] == "/internal/jobs/failures?limit=1&cursor=a_b"
    assert (await client.get("/v1/admin/jobs/nobody/failures", headers=auth())).status_code in (404, 503)

    down.on("listing", "POST", "/internal/jobs/", {"id": failure["id"], "status": "resolved"})
    r = await client.post(f"/v1/admin/jobs/listing/{failure['id']}/retry", headers=auth())
    assert r.json()["status"] == "resolved"
    entry = (await client.get("/v1/admin/audit?action=job.retried", headers=auth())).json()["items"][0]
    assert entry["detail"] == {"service": "listing", "status": "resolved"}


async def test_a_services_failed_jobs_page_without_missing_one(client: AsyncClient, db: Database) -> None:
    async with db.transaction() as tx:  # the same moment, so only the ID tells them apart
        await tx.execute("insert into consumer_failures (event_id, consumer, event_type, envelope, error, "
                         "attempts, failed_at) select gen_random_uuid(), 'c' || i, 'stage.scored', '{}', 'E', 5, now() "
                         "from generate_series(1, 7) i")
        await tx.execute("update consumer_failures set resolved_at = now() where consumer = 'c1'")
    seen, cursor = [], ""
    while cursor is not None:
        page = (await client.get("/v1/admin/jobs/admin/failures", params={"limit": 2, "cursor": cursor},
                                 headers=auth())).json()
        seen += [f["consumer"] for f in page["items"]]
        cursor = page["next_cursor"]
    assert sorted(seen) == ["c2", "c3", "c4", "c5", "c6", "c7"]
    own = [j for j in (await client.get("/v1/admin/jobs", headers=auth())).json()["items"] if j["service"] == "admin"]
    assert own[0]["failed"] == 6
    async with db.transaction() as tx:
        await tx.execute("delete from consumer_failures")


async def test_system_events_are_audited_once(client: AsyncClient, db: Database) -> None:
    ws, listing = uuid.uuid4(), uuid.uuid4()
    e = Envelope.new(type="listing.cap_reached", source="plan", subject=listing, workspace_id=ws,
                     data={"listing_id": listing, "applicants": 200, "cap": 200})
    assert await handle(db, cap_reached, e) and not await handle(db, cap_reached, e)
    b = Envelope.new(type="budget.exceeded", source="plan", subject="platform", workspace_id=None,
                     data={"scope": "platform", "day": datetime.now(UTC).date(), "spent_inr": 2001.5,
                           "limit_inr": 2000})
    await handle(db, budget_exceeded, b)
    items = (await client.get("/v1/admin/audit?limit=2", headers=auth())).json()["items"]
    assert [(i["action"], i["actor_kind"]) for i in items] == [("ai.budget_exceeded", "system"),
                                                              ("listing.cap_reached", "system")]


async def test_audit_log_is_append_only_and_pages(client: AsyncClient, db: Database) -> None:
    admin = uuid.uuid4()
    claims = {"sub": str(admin), "role": "admin", "workspace_id": None}
    from app.repo import audit

    async with db.transaction(claims) as tx:
        for i in range(3):
            await audit.write(tx, actor_kind="admin", actor_id=admin, actor_email=None, action="test.paged",
                              target_type="x", target_id=i, reason="paging")
    async with db.transaction(claims) as tx:
        changed = await tx.execute("update audit_log set reason = 'rewritten'")
        deleted = await tx.execute("delete from audit_log")
    assert changed.rowcount == 0 and deleted.rowcount == 0
    async with db.transaction() as tx:  # not even the service's own system work
        assert (await tx.execute("delete from audit_log")).rowcount == 0
    first = (await client.get("/v1/admin/audit?action=test.paged&limit=2", headers=auth())).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    rest = (await client.get(f"/v1/admin/audit?action=test.paged&limit=2&cursor={first['next_cursor']}",
                             headers=auth())).json()
    assert [i["target_id"] for i in first["items"] + rest["items"]] == ["2", "1", "0"]
    # An admin can't write an entry in someone else's name
    async with db.transaction(claims) as tx:
        try:
            await audit.write(tx, actor_kind="admin", actor_id=uuid.uuid4(), actor_email=None, action="forged",
                              target_type="x", target_id=1)
            raise AssertionError("forged entry was accepted")
        except Exception as exc:
            assert "row-level security" in str(exc)


async def test_workspaces_merge_identity_and_plan(client: AsyncClient, down: FakeDownstream) -> None:
    ws = uuid.uuid4()
    down.on("identity", "GET", "/internal/admin/workspaces", {"items": [ws_row(ws)], "next_cursor": None})
    down.on("plan", "POST", "/internal/workspaces/summary", {"next_cursor": None, "items": [
        {"workspace_id": str(ws), "listings_used": 2, "listings_quota": 2, "applicant_cap": 200,
         "ai_spent_today_inr": 3.5}]})
    rows = (await client.get("/v1/admin/workspaces", params={"q": "Acme & Co"}, headers=auth())).json()["items"]
    assert rows[0]["listings_used"] == 2 and rows[0]["ai_spent_today_inr"] == 3.5
    assert ("identity", "GET", "/internal/admin/workspaces?q=Acme+%26+Co&limit=25", None) in down.calls


async def test_lists_pass_the_page_on_to_the_service_that_has_it(client: AsyncClient, down: FakeDownstream) -> None:
    a, b = uuid.uuid4(), uuid.uuid4()
    for service, path, public, row in (("identity", "users", "users", user_row(a)),
                                       ("identity", "workspaces", "workspaces", ws_row(a))):
        down.on(service, "GET", f"/internal/admin/{path}", {"items": [row], "next_cursor": "next"})
        page = (await client.get(f"/v1/admin/{public}", params={"cursor": "1_x", "limit": 1}, headers=auth())).json()
        assert [r["id"] for r in page["items"]] == [str(a)] and page["next_cursor"] == "next"
        assert (service, "GET", f"/internal/admin/{path}?cursor=1_x&limit=1", None) in down.calls
    down.on("identity", "GET", "/internal/admin/invites", {"items": [], "next_cursor": "next"})
    page = (await client.get("/v1/admin/invites", params={"page": 2}, headers=auth())).json()
    assert page["items"] == [] and page["next_cursor"] == "next"
    assert ("identity", "GET", "/internal/admin/invites?page=2&limit=25", None) in down.calls
    down.on("listing", "GET", "/internal/admin/listings", {"items": [], "next_cursor": None})
    await client.get("/v1/admin/listings", params={"ids": [str(a), str(b)]}, headers=auth())
    assert ("listing", "GET", f"/internal/admin/listings?ids={a}&ids={b}&limit=25", None) in down.calls


async def test_ai_cost_per_candidate_comes_from_analytics(client: AsyncClient, down: FakeDownstream) -> None:
    ws = uuid.uuid4()
    answer = {"days": 30, "ai_cost_inr": 12.5, "voice_minutes": 40.0, "voice_cost_inr": 100.0, "candidates": 25,
              "cost_per_candidate_inr": 4.5, "voice_price_inr_per_minute": 2.5, "listings": [
                  {"listing_id": str(uuid.uuid4()), "workspace_id": str(ws), "candidates": 25, "calls": 300,
                   "input_tokens": 900_000, "output_tokens": 100_000, "ai_cost_inr": 12.5,
                   "by_service": {"screening": 5.0, "interview": 7.5}, "voice_minutes": 40.0, "voice_cost_inr": 100.0,
                   "cost_per_candidate_inr": 4.5}]}
    down.on("analytics", "GET", "/internal/ai-cost", answer)
    r = await client.get(f"/v1/admin/ai-cost?days=30&workspace_id={ws}", headers=auth())
    assert r.status_code == 200 and r.json()["cost_per_candidate_inr"] == 4.5
    assert down.calls[-1][:3] == ("analytics", "GET", f"/internal/ai-cost?days=30&workspace_id={ws}")
    assert (await client.get("/v1/admin/ai-cost", headers=auth("manager"))).status_code == 403


async def test_what_an_organisations_admin_does_is_in_the_audit_log(client: AsyncClient, down: FakeDownstream,
                                                                    db: Database) -> None:
    ws, actor, person = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    down.on("identity", "GET", f"/internal/admin/users/{actor}", user_row(actor, email="founder@acme.in"))
    e = Envelope.new(type="organisation.changed", source="identity", subject=person, workspace_id=ws, data={
        "action": "role_changed", "actor_id": actor, "target_type": "user", "target_id": person, "role": "admin"})
    assert await handle(db, organisation_changed, e) and not await handle(db, organisation_changed, e)
    [entry] = (await client.get(f"/v1/admin/audit?workspace_id={ws}", headers=auth())).json()["items"]
    assert (entry["action"], entry["actor_kind"], entry["actor_email"], entry["target_id"], entry["detail"]) == (
        "team.role_changed", "manager", "founder@acme.in", str(person), {"role": "admin"})


async def test_an_export_of_candidate_reports_is_audited(client: AsyncClient, down: FakeDownstream,
                                                         db: Database) -> None:
    ws, actor, listing = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    down.on("identity", "GET", f"/internal/admin/users/{actor}", user_row(actor, email="founder@acme.in"))
    e = Envelope.new(type="candidates.exported", source="outcome", subject=listing, workspace_id=ws, data={
        "export_id": uuid.uuid4(), "listing_id": listing, "actor_id": actor, "format": "pdf", "candidates": 3,
        "names_hidden": True})
    assert await handle(db, candidates_exported, e)
    [entry] = (await client.get(f"/v1/admin/audit?workspace_id={ws}", headers=auth())).json()["items"]
    assert (entry["action"], entry["actor_email"], entry["target_id"], entry["detail"]) == (
        "candidates.exported", "founder@acme.in", str(listing),
        {"format": "pdf", "candidates": 3, "names_hidden": True})


async def test_another_services_refusal_keeps_its_facts(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    refusal = Problem(409, "version_conflict", "Someone else changed this", detail="Load it again", current_version=7)

    async def answer(*args: Any, **kw: Any) -> Response:
        return Response(409, json=refusal.to_dict("/internal/x") | {"trace_id": "theirs"},
                        headers={"content-type": "application/problem+json"})

    monkeypatch.setattr(clients, "call_internal", answer)
    with pytest.raises(Problem) as caught:
        await clients.Downstream(settings).call("listing", "GET", "/internal/x")
    assert caught.value.to_dict() | {"trace_id": None} == refusal.to_dict() | {"trace_id": None}
