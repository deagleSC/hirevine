"""The plan service: the Phase 3 exit criteria (the third listing and the 201st applicant refused under
concurrency, an admin grant showing on the plan page), the budgets, and who may call what."""

from __future__ import annotations

import asyncio
import uuid

from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import rls_gaps

from app.events.consumers import grant_free_plan, record_ai_usage, user_deleted
from tests.conftest import URLS, auth, svc


def test_every_table_has_rls() -> None:
    assert rls_gaps(URLS["admin"], "plan") == []


async def reserve(client: AsyncClient, workspace: uuid.UUID, job: uuid.UUID | None = None):
    return await client.post("/internal/reserve-listing", headers=svc("listing"),
                             json={"job_id": str(job or uuid.uuid4()), "workspace_id": str(workspace)})


async def admit(client: AsyncClient, workspace: uuid.UUID, job: uuid.UUID, candidate: uuid.UUID | None = None):
    return await client.post("/internal/admit-applicant", headers=svc("application"),
                             json={"job_id": str(job), "workspace_id": str(workspace),
                                   "candidate_id": str(candidate or uuid.uuid4())})


async def test_third_listing_is_refused_under_concurrency(client: AsyncClient) -> None:
    ws = uuid.uuid4()
    results = await asyncio.gather(*(reserve(client, ws) for _ in range(6)))
    codes = sorted(r.status_code for r in results)
    assert codes == [200, 200, 409, 409, 409, 409]
    refused = next(r for r in results if r.status_code == 409).json()
    assert refused["code"] == "plan_limit" and refused["listings_quota"] == 2

    usage = (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()
    assert (usage["listings_used"], usage["listings_quota"]) == (2, 2)
    assert [g["source"] for g in usage["grants"]] == ["free_plan"]


async def test_reserving_is_idempotent_and_a_release_frees_the_slot(client: AsyncClient) -> None:
    ws, job = uuid.uuid4(), uuid.uuid4()
    assert (await reserve(client, ws, job)).status_code == 200
    assert (await reserve(client, ws, job)).status_code == 200  # the same listing again: still one slot
    assert (await reserve(client, ws)).status_code == 200
    assert (await reserve(client, ws)).status_code == 409
    r = await client.post("/internal/release-listing", headers=svc("listing"),
                          json={"job_id": str(job), "workspace_id": str(ws)})
    assert r.status_code == 204
    assert (await reserve(client, ws)).status_code == 200


async def test_admin_grant_raises_the_quota_and_shows_on_the_plan_page(client: AsyncClient,
                                                                       dispatcher: RecordingDispatcher) -> None:
    ws, admin = uuid.uuid4(), uuid.uuid4()
    for _ in range(2):
        await reserve(client, ws)
    assert (await reserve(client, ws)).status_code == 409
    dispatcher.sent.clear()
    r = await client.post("/internal/grants", headers=svc("admin"),
                          json={"workspace_id": str(ws), "listings": 3, "actor_id": str(admin),
                                "reason": "Pilot customer"})
    assert r.status_code == 200 and r.json()["source"] == "admin"
    assert [e.type for e in dispatcher.sent] == ["quota.granted"]
    assert dispatcher.sent[0].data == {"grant_id": r.json()["id"], "listings": 3, "source": "admin"}
    assert (await reserve(client, ws)).status_code == 200

    usage = (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()
    assert (usage["listings_used"], usage["listings_quota"]) == (3, 5)
    assert usage["grants"][0] | {"id": None, "created_at": None} == {
        "id": None, "listings": 3, "source": "admin", "reason": "Pilot customer", "actor_id": str(admin),
        "created_at": None}
    # Another workspace's manager sees only their own plan
    other = (await client.get("/v1/plan/usage", headers=auth("manager", uuid.uuid4()))).json()
    assert other["listings_used"] == 0 and len(other["grants"]) == 1


async def test_201st_applicant_is_refused_under_concurrency(client: AsyncClient,
                                                            dispatcher: RecordingDispatcher) -> None:
    ws, job = uuid.uuid4(), uuid.uuid4()
    first = uuid.uuid4()
    assert (await admit(client, ws, job, first)).status_code == 200
    results = await asyncio.gather(*(admit(client, ws, job) for _ in range(204)))
    codes = [r.status_code for r in results]
    assert codes.count(200) == 199 and codes.count(409) == 5
    assert {r.json()["code"] for r in results if r.status_code == 409} == {"applications_closed"}
    # A candidate already admitted counts once, even after the cap is reached
    again = await admit(client, ws, job, first)
    assert again.status_code == 200 and again.json() == {"admitted": True, "applicants": 200, "cap": 200}
    reached = [e for e in dispatcher.sent if e.type == "listing.cap_reached"]
    assert len(reached) == 1 and reached[0].data == {"listing_id": str(job), "applicants": 200, "cap": 200}


async def test_admin_cap_change_reopens_a_full_listing(client: AsyncClient,
                                                       dispatcher: RecordingDispatcher) -> None:
    ws, job = uuid.uuid4(), uuid.uuid4()
    await reserve(client, ws, job)
    r = await client.post("/internal/applicant-caps", headers=svc("admin"),
                          json={"workspace_id": str(ws), "applicant_cap": 2, "actor_id": str(uuid.uuid4()),
                                "reason": "Small trial"})
    assert r.status_code == 204
    assert [(await admit(client, ws, job)).status_code for _ in range(3)] == [200, 200, 409]
    await client.post("/internal/applicant-caps", headers=svc("admin"),
                      json={"workspace_id": str(ws), "applicant_cap": 3, "actor_id": str(uuid.uuid4()),
                            "reason": "Raised for the pilot"})
    assert [(await admit(client, ws, job)).status_code for _ in range(2)] == [200, 409]
    assert len([e for e in dispatcher.sent if e.type == "listing.cap_reached"]) == 2
    usage = (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()
    assert usage["applicant_cap"] == 3 and usage["plan_applicant_cap"] == 200
    assert usage["listings"] == [{"listing_id": str(job), "applicants": 3, "cap": 3, "cap_reached": True}]
    assert [c["reason"] for c in usage["cap_changes"]] == ["Raised for the pilot", "Small trial"]


async def test_a_released_applicant_frees_a_place(client: AsyncClient) -> None:
    ws, job, cand = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await client.post("/internal/applicant-caps", headers=svc("admin"),
                      json={"workspace_id": str(ws), "applicant_cap": 1, "actor_id": str(uuid.uuid4()),
                            "reason": "Test"})
    assert (await admit(client, ws, job, cand)).status_code == 200
    assert (await admit(client, ws, job)).status_code == 409
    await client.post("/internal/release-applicant", headers=svc("application"),
                      json={"job_id": str(job), "workspace_id": str(ws), "candidate_id": str(cand)})
    assert (await admit(client, ws, job)).status_code == 200


async def test_free_plan_is_granted_once(db: Database, bus, client: AsyncClient) -> None:
    ws = uuid.uuid4()
    event = Envelope.new(type="workspace.created", source="identity", subject=ws,
                         data={"workspace_id": ws, "owner_id": uuid.uuid4()}, workspace_id=ws)
    assert await handle(db, grant_free_plan, event)
    assert not await handle(db, grant_free_plan, event)
    usage = (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()
    assert usage["listings_quota"] == 2 and len(usage["grants"]) == 1


def usage_event(ws: uuid.UUID | None, model: str, tokens: int) -> Envelope:
    return Envelope.new(type="ai.usage.recorded", source="screening", subject=ws or "platform",
                        data={"service": "screening", "items": [
                            {"task": "resume_score", "model": model, "calls": 1, "input_tokens": tokens,
                             "output_tokens": 0}]}, workspace_id=ws)


async def check(client: AsyncClient, ws: uuid.UUID) -> dict:
    return (await client.get(f"/internal/budget?workspace_id={ws}", headers=svc("screening"))).json()


async def test_workspace_budget_stops_new_ai_work_and_alerts_once(db: Database, client: AsyncClient,
                                                                  dispatcher: RecordingDispatcher) -> None:
    # Workspace budget is ₹5 a day; the default price is ₹1,000 per million tokens.
    ws = uuid.uuid4()
    assert (await check(client, ws))["allowed"] is True
    e1 = usage_event(ws, "pricey", 3000)  # ₹3
    assert await handle(db, record_ai_usage, e1)
    assert not await handle(db, record_ai_usage, e1)  # a repeat delivery isn't counted twice
    assert (await check(client, ws))["allowed"] is True
    await handle(db, record_ai_usage, usage_event(ws, "pricey", 2500))  # ₹5.50
    status = await check(client, ws)
    assert status["allowed"] is False and status["scope"] == "workspace" and status["resets_at"]
    await handle(db, record_ai_usage, usage_event(ws, "pricey", 1000))
    exceeded = [e for e in dispatcher.sent if e.type == "budget.exceeded" and e.workspace_id == ws]
    assert len(exceeded) == 1 and exceeded[0].data["scope"] == "workspace"
    assert exceeded[0].data["spent_inr"] == 5.5 and exceeded[0].data["limit_inr"] == 5.0
    # Another workspace is unaffected; cheap models cost what MODEL_PRICES says
    other = uuid.uuid4()
    await handle(db, record_ai_usage, usage_event(other, "cheap", 1_000_000))  # ₹1
    assert (await check(client, other))["allowed"] is True

    # An admin raises this workspace's budget
    r = await client.post("/internal/budgets", headers=svc("admin"),
                          json={"workspace_id": str(ws), "limit_inr": 20, "actor_id": str(uuid.uuid4()),
                                "reason": "Pilot week"})
    assert r.status_code == 204
    assert (await check(client, ws))["allowed"] is True

    report = (await client.get(f"/internal/ai-usage?days=7&workspace_id={ws}", headers=svc("admin"))).json()
    assert report["today"]["workspace_limit_inr"] == 20 and report["today"]["workspace_spent_inr"] == 6.5
    assert sum(r["calls"] for r in report["rows"]) == 3


async def test_platform_budget_stops_everyone(db: Database, client: AsyncClient, dispatcher: RecordingDispatcher,
                                              ) -> None:
    await client.post("/internal/budgets", headers=svc("admin"),
                      json={"limit_inr": 0.01, "actor_id": str(uuid.uuid4()), "reason": "Freeze test"})
    await handle(db, record_ai_usage, usage_event(None, "pricey", 100))
    status = await check(client, uuid.uuid4())
    assert status == status | {"allowed": False, "scope": "platform"}
    assert any(e.type == "budget.exceeded" and e.data["scope"] == "platform" for e in dispatcher.sent)
    await client.post("/internal/budgets", headers=svc("admin"),
                      json={"limit_inr": 100000, "actor_id": str(uuid.uuid4()), "reason": "Back to normal"})
    assert (await check(client, uuid.uuid4()))["allowed"] is True


async def test_internal_routes_check_the_caller(client: AsyncClient) -> None:
    ws = uuid.uuid4()
    body = {"job_id": str(uuid.uuid4()), "workspace_id": str(ws)}
    assert (await client.post("/internal/reserve-listing", json=body)).status_code == 401
    assert (await client.post("/internal/reserve-listing", headers=svc("builder"), json=body)).status_code == 403
    grant = {"workspace_id": str(ws), "listings": 5, "actor_id": str(uuid.uuid4()), "reason": "Me"}
    assert (await client.post("/internal/grants", headers=svc("listing"), json=grant)).status_code == 403
    # A manager's token is not a service token
    assert (await client.post("/internal/grants", headers=auth("manager", ws), json=grant)).status_code in (401, 403)
    # The AI services may ask about the budget; others may not
    for caller, code in (("builder", 200), ("screening", 200), ("assessment", 200), ("application", 403)):
        assert (await client.get(f"/internal/budget?workspace_id={ws}", headers=svc(caller))).status_code == code
    # Candidates and admins have no manager plan page
    assert (await client.get("/v1/plan/usage", headers=auth("candidate"))).status_code == 403


async def test_summary_and_workspace_plan_for_admin(client: AsyncClient) -> None:
    ws = uuid.uuid4()
    await reserve(client, ws)
    r = await client.post("/internal/workspaces/summary", headers=svc("admin"),
                          json={"workspace_ids": [str(ws)]})
    assert r.json()[0] | {"ai_spent_today_inr": 0} == {"workspace_id": str(ws), "listings_used": 1,
                                                        "listings_quota": 2, "applicant_cap": 200,
                                                        "ai_spent_today_inr": 0}
    full = (await client.get(f"/internal/workspaces/{ws}/plan", headers=svc("admin"))).json()
    assert full["listings_used"] == 1 and full["budget"]["workspace_limit_inr"] == 5.0


# ---- invite links --------------------------------------------------------------------------------


async def invite(client: AsyncClient, email: str = "founder@acme.in", listings: int = 5) -> tuple[dict, str]:
    r = await client.post("/internal/invites", headers=svc("admin"), json={
        "email": email, "listings": listings, "expires_in_days": 14, "actor_id": str(uuid.uuid4()), "reason": "Pilot"})
    assert r.status_code == 201, r.text
    return r.json()["invite"], r.json()["code"]


async def redeem(client: AsyncClient, code: str, ws: uuid.UUID, email: str = "founder@acme.in",
                 user: uuid.UUID | None = None):
    return await client.post("/internal/invites/redeem", headers=svc("admin"), json={
        "code": code, "email": email, "user_id": str(user or uuid.uuid4()), "workspace_id": str(ws)})


async def test_an_invite_grants_once_under_concurrency(client: AsyncClient, db: Database,
                                                       dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    made, code = await invite(client)
    assert made["status"] == "open"
    async with db.transaction() as tx:  # the code itself is never stored
        row = await tx.fetch_one("select * from invite_links where id = :id", {"id": made["id"]})
    assert code not in str(row)
    offer = await client.post("/internal/invites/check", headers=svc("admin"), json={"code": code})
    assert (offer.json()["email"], offer.json()["listings"]) == ("founder@acme.in", 5)

    results = await asyncio.gather(*(redeem(client, code, ws) for _ in range(4)))
    assert sorted(r.status_code for r in results) == [200, 409, 409, 409]
    assert next(r for r in results if r.status_code == 200).json() == {"listings": 5, "listings_quota": 7}
    usage = (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()
    assert sorted((g["source"], g["listings"]) for g in usage["grants"]) == [("free_plan", 2), ("invite_link", 5)]
    assert [e.data["source"] for e in dispatcher.sent if e.type == "quota.granted"] == ["free_plan", "invite_link"]
    r = await client.post("/internal/invites/check", headers=svc("admin"), json={"code": code})
    assert r.status_code == 409 and r.json()["code"] == "invite_used"
    r = await client.post(f"/internal/invites/{made['id']}/revoke", headers=svc("admin"))
    assert r.status_code == 409


async def test_an_invite_refuses_others_and_dead_links(client: AsyncClient, db: Database) -> None:
    ws = uuid.uuid4()
    _, code = await invite(client)
    r = await redeem(client, code, ws, email="someone@else.in")
    assert r.status_code == 403 and r.json()["code"] == "invite_other_email"
    assert (await redeem(client, code, ws, email="Founder@Acme.in")).status_code == 200  # and it wasn't used up

    cancelled, code = await invite(client)
    assert (await client.post(f"/internal/invites/{cancelled['id']}/revoke", headers=svc("admin"))
            ).json()["status"] == "revoked"
    assert (await redeem(client, code, ws)).json()["code"] == "invite_revoked"

    old, code = await invite(client)
    async with db.transaction() as tx:
        await tx.execute("update invite_links set expires_at = now() where id = :id", {"id": old["id"]})
    assert (await redeem(client, code, ws)).json()["code"] == "invite_expired"
    assert (await redeem(client, "made-up", ws)).status_code == 404
    statuses = {i["id"]: i["status"] for i in (await client.get("/internal/invites", headers=svc("admin"))).json()}
    assert (statuses[cancelled["id"]], statuses[old["id"]]) == ("revoked", "expired")
    assert (await client.get("/internal/invites", headers=svc("listing"))).status_code == 403


async def test_a_deleted_user_leaves_no_address_behind(client: AsyncClient, db: Database) -> None:
    ws, user = uuid.uuid4(), uuid.uuid4()
    made, code = await invite(client)
    assert (await redeem(client, code, ws, user=user)).status_code == 200
    e = Envelope.new(type="user.deleted", source="identity", subject=user, workspace_id=None, data={"user_id": user})
    await handle(db, user_deleted, e)
    ids = [i["id"] for i in (await client.get("/internal/invites", headers=svc("admin"))).json()]
    assert made["id"] not in ids
    assert (await client.get("/v1/plan/usage", headers=auth("manager", ws))).json()["listings_quota"] == 7
