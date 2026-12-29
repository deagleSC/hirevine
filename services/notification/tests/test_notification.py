from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_testing import rls_gaps

from app.events.consumers import CONSUMERS
from tests.conftest import URLS, auth


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "notification") == []


async def deliver(db: Database, type_: str, ws: uuid.UUID, data: dict[str, Any]) -> Envelope:
    env = Envelope.new(type=type_, source="application", subject=data.get("application_id"), workspace_id=ws,
                       data=data)
    for c in CONSUMERS:
        if c.event_type == type_:
            await handle(db, c, env)
            assert not await handle(db, c, env)
    return env


def ids(listing: uuid.UUID, candidate: uuid.UUID) -> dict[str, str]:
    return {"application_id": str(uuid.uuid4()), "listing_id": str(listing), "candidate_id": str(candidate)}


async def test_apply_notifies_the_manager_and_the_candidate_once(client: AsyncClient, db: Database) -> None:
    ws, listing, candidate = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await deliver(db, "application.submitted", ws, ids(listing, candidate) | {"resume_id": str(uuid.uuid4()),
                                                                              "pipeline_version": 1})
    mgr = (await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))).json()
    assert [n["title"] for n in mgr["items"]] == ["New application for Backend engineer"] and mgr["unread"] == 1
    assert mgr["items"][0]["link"].startswith(f"/listings/{listing}/candidates")
    me = (await client.get("/v1/notification/notifications", headers=auth("candidate", candidate))).json()
    assert me["items"][0]["title"] == "Application received: Backend engineer"
    # Nobody else sees them
    other = (await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=uuid.uuid4())))
    assert other.json()["items"] == []
    assert (await client.get("/v1/notification/notifications", headers=auth("candidate"))).json()["items"] == []


async def test_invites_carry_the_deadline_in_ist_and_mark_read(client: AsyncClient, db: Database) -> None:
    ws, listing, candidate = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    deadline = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)
    await deliver(db, "stage.invited", ws, ids(listing, candidate) | {
        "stage_run_id": str(uuid.uuid4()), "node_type": "take_home", "deadline": deadline.isoformat()})
    page = (await client.get("/v1/notification/notifications", headers=auth("candidate", candidate))).json()
    n = page["items"][0]
    assert n["title"] == "You are invited to the take-home assignment for Backend engineer"
    assert "22 Dec, 5:30 PM IST" in n["body"]
    r = await client.post("/v1/notification/notifications/read", json={}, headers=auth("candidate", candidate))
    assert r.json() == {"unread": 0}


async def test_notifications_from_the_same_moment_are_not_skipped(client: AsyncClient, db: Database) -> None:
    candidate = uuid.uuid4()
    for _ in range(3):
        await deliver(db, "application.submitted", uuid.uuid4(), ids(uuid.uuid4(), candidate) | {
            "resume_id": str(uuid.uuid4()), "pipeline_version": 1})
    async with db.transaction() as tx:
        await tx.execute("update notifications set updated_at = now() where user_id = :u", {"u": candidate})
    seen, cursor = set(), ""
    for _ in range(3):
        page = (await client.get("/v1/notification/notifications", params={"limit": 1, "cursor": cursor},
                                 headers=auth("candidate", candidate))).json()
        seen |= {n["id"] for n in page["items"]}
        cursor = page["next_cursor"]
    assert len(seen) == 3 and cursor is None


async def test_scores_and_review_requests_go_to_the_manager(client: AsyncClient, db: Database) -> None:
    ws, listing = uuid.uuid4(), uuid.uuid4()
    base = {"application_id": str(uuid.uuid4()), "listing_id": str(listing), "node_type": "resume_analysis"}
    await deliver(db, "stage.scored", ws, base | {"status": "scored", "score": 78.5})
    await deliver(db, "stage.scored", ws, base | {"status": "needs_review", "reason": "unreadable"})
    titles = [n["title"] for n in (await client.get("/v1/notification/notifications",
                                                    headers=auth("manager", workspace_id=ws))).json()["items"]]
    assert titles == ["A resume for Backend engineer requires your review", "Resume analysed for Backend engineer"]


async def test_stream_sends_the_count_then_new_notifications(client: AsyncClient, db: Database) -> None:
    ws, listing, candidate = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    async def later() -> None:
        await asyncio.sleep(0.2)
        await deliver(db, "application.submitted", ws, ids(listing, candidate) | {"resume_id": str(uuid.uuid4()),
                                                                                  "pipeline_version": 1})

    task = asyncio.create_task(later())
    body = ""
    async with client.stream("GET", "/v1/notification/stream", headers=auth("candidate", candidate)) as r:
        assert r.headers["content-type"].startswith("text/event-stream")
        async for chunk in r.aiter_text():
            body += chunk
    await task
    events = [b for b in body.split("\n\n") if b.startswith("event:") or "\nevent:" in b]
    kinds = [line.split(": ", 1)[1] for b in events for line in b.splitlines() if line.startswith("event:")]
    assert kinds[0] == "unread" and "notification" in kinds
    data = next(json.loads(b.split("data: ", 1)[1]) for b in events if "event: notification" in b)
    assert data["title"] == "Application received: Backend engineer"


async def test_plan_and_moderation_events_tell_the_manager(client: AsyncClient, db: Database) -> None:
    ws, listing = uuid.uuid4(), uuid.uuid4()
    await deliver(db, "listing.cap_reached", ws, {"listing_id": str(listing), "applicants": 200, "cap": 200})
    await deliver(db, "listing.moderated", ws, {"listing_id": str(listing), "action": "hide"})
    await deliver(db, "quota.granted", ws, {"grant_id": str(uuid.uuid4()), "listings": 3, "source": "admin"})
    await deliver(db, "quota.granted", ws, {"grant_id": str(uuid.uuid4()), "listings": 2, "source": "free_plan"})
    await deliver(db, "budget.exceeded", ws, {"scope": "workspace", "day": "2026-12-17", "spent_inr": 101.2,
                                              "limit_inr": 100})
    page = (await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))).json()
    got = {n["kind"]: (n["title"], n["link"]) for n in page["items"]}
    assert got == {
        "listing_cap_reached": ("Backend engineer reached its applicant limit", "/plan"),
        "listing_hidden": ("Hirevine hid Backend engineer from the job board", f"/listings/{listing}"),
        "quota_granted": ("You can publish 3 more listings", "/plan"),
        "ai_budget_reached": ("AI processing is paused until tomorrow", "/plan"),
    }


async def test_online_assessment_invites_and_grades(client: AsyncClient, db: Database) -> None:
    ws, listing, candidate = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    deadline = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)
    base = ids(listing, candidate)
    await deliver(db, "stage.invited", ws, base | {"stage_run_id": str(uuid.uuid4()), "node_type": "online_assessment",
                                                   "deadline": deadline.isoformat(), "pipeline_version": 1})
    n = (await client.get("/v1/notification/notifications", headers=auth("candidate", candidate))).json()["items"][0]
    assert n["title"] == "You are invited to the online assessment for Backend engineer"
    assert "timer starts when you select Start" in n["body"] and "Start it by 22 Dec, 5:30 PM IST" in n["body"]
    oa = {"application_id": base["application_id"], "listing_id": str(listing), "node_type": "online_assessment"}
    await deliver(db, "stage.scored", ws, oa | {"status": "scored", "score": 64})
    await deliver(db, "stage.scored", ws, oa | {"status": "needs_review", "reason": "no_questions"})
    titles = [n["title"] for n in (await client.get("/v1/notification/notifications",
                                                    headers=auth("manager", workspace_id=ws))).json()["items"]]
    assert titles == ["An online assessment for Backend engineer requires your review",
                      "Online assessment graded for Backend engineer"]


def test_take_home_notes() -> None:
    """Phase 5: the invite says what to hand in, the team hears of a hand-in and of a review that needs them, and
    the candidate hears of an extension."""
    from app.domain.compose import compose

    ws, cand = uuid.uuid4(), uuid.uuid4()
    base = {"listing_id": str(uuid.uuid4()), "application_id": str(uuid.uuid4()), "node_type": "take_home"}
    invite = compose("stage.invited", base | {"candidate_id": str(cand), "deadline": "2026-12-20T12:30:00+00:00"},
                     ws, "Backend engineer")
    assert invite[0].user_id == cand and "public GitHub repository or a document" in invite[0].body
    assert "20 Dec, 6:00 PM IST" in invite[0].body
    handed = compose("stage.submitted", base | {"by": "candidate"}, ws, "Backend engineer")
    assert handed[0].audience == "workspace" and handed[0].kind == "takehome_submitted"
    stuck = compose("stage.scored", base | {"status": "needs_review", "reason": "nothing_to_review"}, ws, "BE")
    assert stuck[0].title == "A take-home assignment for BE requires your review"
    assert "nothing readable" in stuck[0].body
    reviewed = compose("stage.scored", base | {"status": "scored", "score": 71.5}, ws, "BE")
    assert reviewed[0].title == "Take-home reviewed for BE"
    extended = compose("stage.extended", base | {"candidate_id": str(cand), "deadline": "2026-12-22T04:30:00+00:00"},
                       ws, "BE")
    assert extended[0].user_id == cand and "22 Dec, 10:00 AM IST" in extended[0].body
    # Online assessment submissions aren't announced: the graded result is.
    assert compose("stage.submitted", base | {"node_type": "online_assessment", "by": "timeout"}, ws, "BE") == []


def test_ai_interview_notes() -> None:
    """Phase 6: the invite says voice or typed and the start-by time; the team hears the interview finished, was
    scored, or needs them."""
    from app.domain.compose import compose

    ws, cand = uuid.uuid4(), uuid.uuid4()
    base = {"listing_id": str(uuid.uuid4()), "application_id": str(uuid.uuid4()), "node_type": "ai_interview"}
    invite = compose("stage.invited", base | {"candidate_id": str(cand), "deadline": "2026-12-25T06:30:00+00:00"},
                     ws, "BE")
    assert invite[0].title == "You are invited to the AI interview for BE"
    assert "voice call" in invite[0].body and "25 Dec, 12:00 PM IST" in invite[0].body
    done = compose("stage.submitted", base | {"by": "timeout"}, ws, "BE")
    assert done[0].audience == "workspace" and done[0].kind == "interview_submitted"
    assert compose("stage.scored", base | {"status": "scored", "score": 62.5}, ws, "BE")[0].title == \
        "AI interview scored for BE"
    stuck = compose("stage.scored", base | {"status": "needs_review", "reason": "no_answers"}, ws, "BE")
    assert stuck[0].title == "An AI interview for BE requires your review" and "did not answer" in stuck[0].body


async def test_routine_news_rolls_up_per_listing_until_read(client: AsyncClient, db: Database) -> None:
    ws, listing, other = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    mgr = auth("manager", workspace_id=ws)
    for _ in range(3):
        await deliver(db, "application.submitted", ws, ids(listing, uuid.uuid4()) | {
            "resume_id": str(uuid.uuid4()), "pipeline_version": 1})
    await deliver(db, "application.submitted", ws, ids(other, uuid.uuid4()) | {
        "resume_id": str(uuid.uuid4()), "pipeline_version": 1})
    page = (await client.get("/v1/notification/notifications", headers=mgr)).json()
    assert page["unread"] == 2
    rolled = next(n for n in page["items"] if n["count"] == 3)
    assert rolled["title"] == "3 new applications for Backend engineer"
    assert rolled["link"] == f"/listings/{listing}/candidates"
    single = next(n for n in page["items"] if n["count"] == 1)
    assert single["title"] == "New application for Backend engineer"
    assert single["link"].startswith(f"/listings/{other}/candidates/")

    # Needs-you notes stay one per candidate, beside the roll-up.
    base = {"application_id": str(uuid.uuid4()), "listing_id": str(listing), "node_type": "resume_analysis"}
    await deliver(db, "stage.scored", ws, base | {"status": "needs_review", "reason": "unreadable"})
    await deliver(db, "stage.scored", ws, base | {"status": "needs_review", "reason": "unreadable",
                                                  "application_id": str(uuid.uuid4())})
    page = (await client.get("/v1/notification/notifications", headers=mgr)).json()
    assert sum(n["kind"] == "stage_needs_review" for n in page["items"]) == 2

    # Once read, the next application starts a new notification at the top.
    await client.post("/v1/notification/notifications/read", json={"ids": [rolled["id"]]}, headers=mgr)
    await deliver(db, "application.submitted", ws, ids(listing, uuid.uuid4()) | {
        "resume_id": str(uuid.uuid4()), "pipeline_version": 1})
    page = (await client.get("/v1/notification/notifications", headers=mgr)).json()
    assert page["items"][0]["title"] == "New application for Backend engineer" and page["items"][0]["count"] == 1
    assert next(n for n in page["items"] if n["id"] == rolled["id"])["read"]


async def test_scores_roll_up_per_stage(client: AsyncClient, db: Database) -> None:
    ws, listing = uuid.uuid4(), uuid.uuid4()
    for node in ("resume_analysis", "resume_analysis", "online_assessment"):
        await deliver(db, "stage.scored", ws, {"application_id": str(uuid.uuid4()), "listing_id": str(listing),
                                               "node_type": node, "status": "scored", "score": 70})
    titles = sorted(n["title"] for n in (await client.get(
        "/v1/notification/notifications", headers=auth("manager", workspace_id=ws))).json()["items"])
    assert titles == ["2 resumes analysed for Backend engineer", "Online assessment graded for Backend engineer"]


async def test_closing_and_releasing_outcomes(client: AsyncClient, db: Database) -> None:
    """Phase 7: the team hears the listing closed and when outcomes are ready; every candidate hears at once that
    their decision is ready, from one event."""
    ws, listing = uuid.uuid4(), uuid.uuid4()
    await deliver(db, "listing.closed", ws, {"listing_id": str(listing), "mode": "wait",
                                             "cutoff_at": "2026-12-25T06:30:00+00:00"})
    await deliver(db, "outcome.ready", ws, {"listing_id": str(listing), "candidates": 3})
    mgr = (await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))).json()
    by_kind = {n["kind"]: n for n in mgr["items"]}
    assert by_kind["listing_closed"]["title"] == "Backend engineer is closed"
    assert "until 25 Dec, 12:00 PM IST" in by_kind["listing_closed"]["body"]
    assert by_kind["outcome_ready"]["title"] == "Outcomes for Backend engineer are ready to review"
    assert "3 candidates" in by_kind["outcome_ready"]["body"]
    assert by_kind["outcome_ready"]["link"] == f"/listings/{listing}/outcome"

    people = [(uuid.uuid4(), uuid.uuid4()) for _ in range(3)]
    await deliver(db, "outcome.released", ws, {"listing_id": str(listing), "recipients": [
        {"application_id": str(a), "candidate_id": str(c)} for a, c in people]})
    for app_id, cand in people:
        page = (await client.get("/v1/notification/notifications", headers=auth("candidate", cand))).json()
        [n] = page["items"]
        assert n["title"] == "Your decision for Backend engineer is ready" and n["link"] == f"/applications/{app_id}"
    # Nothing about it for the team (they released it).
    mgr = (await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))).json()
    assert "outcome_released" not in {n["kind"] for n in mgr["items"]}


async def test_a_support_reply_reaches_the_person_who_asked(client: AsyncClient, db: Database) -> None:
    ws, manager, request = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await deliver(db, "support.replied", ws, {"request_id": str(request), "user_id": str(manager)})
    mine = (await client.get("/v1/notification/notifications", headers=auth("manager", manager, ws))).json()
    assert [(n["title"], n["link"]) for n in mine["items"]] == [("Hirevine support replied", f"/support/{request}")]
    other = await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))
    assert other.json()["items"] == []  # the person, not the whole workspace


async def test_messages_to_support_reach_admins_alone_one_row_a_request(client: AsyncClient, db: Database) -> None:
    ws, request = uuid.uuid4(), uuid.uuid4()
    for _ in range(2):
        await deliver(db, "support.received", ws, {"request_id": str(request)})
    seen = (await client.get("/v1/notification/notifications", headers=auth("admin"))).json()["items"]
    mine = [n for n in seen if n["link"] == f"/support/{request}"]
    assert [(n["kind"], n["count"]) for n in mine] == [("support_received", 2)]
    for who in (auth("manager", workspace_id=ws), auth("candidate")):
        assert (await client.get("/v1/notification/notifications", headers=who)).json()["items"] == []


async def test_notifications_are_read_a_numbered_page_at_a_time(client: AsyncClient, db: Database) -> None:
    ws, candidate = uuid.uuid4(), uuid.uuid4()
    for _ in range(3):
        await deliver(db, "application.submitted", ws, ids(uuid.uuid4(), candidate) | {
            "resume_id": str(uuid.uuid4()), "pipeline_version": 1})
    url, me = "/v1/notification/notifications?limit=2&page=", auth("candidate", candidate)
    first, last = [(await client.get(f"{url}{n}", headers=me)).json() for n in (1, 7)]
    assert (len(first["items"]), first["page"], first["total"]) == (2, 1, 3)
    assert (len(last["items"]), last["page"], last["total"]) == (1, 2, 3)

    # Only the unread ones: what the bell counts, and what "Unread" shows.
    await client.post("/v1/notification/notifications/read", headers=me, json={"ids": [first["items"][0]["id"]]})
    unread = (await client.get(f"{url}1&unread_only=true", headers=me)).json()
    assert unread["total"] == 2 and first["items"][0]["id"] not in [n["id"] for n in unread["items"]]


async def test_an_export_tells_only_the_person_who_asked(client: AsyncClient, db: Database) -> None:
    ws, manager, listing, export = (uuid.uuid4() for _ in range(4))
    await deliver(db, "export.ready", ws, {"export_id": str(export), "listing_id": str(listing),
                                           "user_id": str(manager), "candidates": 3})
    [mine] = (await client.get("/v1/notification/notifications", headers=auth("manager", manager, ws))).json()["items"]
    assert mine["title"].startswith("3 candidate reports for ")
    assert mine["link"] == f"/listings/{listing}/candidates?export={export}"
    other = await client.get("/v1/notification/notifications", headers=auth("manager", workspace_id=ws))
    assert other.json()["items"] == []
