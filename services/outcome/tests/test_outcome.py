"""Freeze at settle, drafts from cited evidence, edits, and a release that reaches every candidate at once, with the
relative score never shown to candidates (the Phase 7 exit criteria)."""

from __future__ import annotations

import json
import uuid
from typing import Any

from httpx import AsyncClient

from hirevine_ai.fake import FakeChatModel
from hirevine_core.db import Database
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import rls_gaps

from app.graphs.schemas import OutcomeDraft
from tests.conftest import URLS, FakeServices, Gate, auth, deliver


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "outcome") == []


def events(dispatcher: RecordingDispatcher, type_: str) -> list[Any]:
    return [e for e in dispatcher.sent if e.type == type_]


async def settle(db: Database, listing_id: uuid.UUID, ws: uuid.UUID, n: int = 0) -> None:
    await deliver(db, "freeze-outcomes", "applications.settled", {"listing_id": str(listing_id), "applications": n}, ws)


async def drafts(db: Database, listing_id: uuid.UUID, ws: uuid.UUID) -> None:
    await deliver(db, "draft-outcome-messages", "outcome.drafts.requested", {"listing_id": str(listing_id)}, ws,
                  source="outcome")


def setup_listing(services: FakeServices) -> tuple[uuid.UUID, uuid.UUID, dict[str, str]]:
    ws = uuid.uuid4()
    lid = services.add_listing(ws)
    ids = {
        "asha": services.add_candidate(lid, "Asha Rao", {"resume_analysis": ("advanced", 82),
                                                        "online_assessment": ("advanced", 75),
                                                        "ai_interview": ("advanced", 70),
                                                        "outcome": ("invited", None)}),
        "ravi": services.add_candidate(lid, "Ravi Kumar", {"resume_analysis": ("advanced", 70),
                                                          "online_assessment": ("stopped", 40)}, strong=False),
        "meera": services.add_candidate(lid, "Meera Iyer", {"resume_analysis": ("scored", 55)}, strong=False),
        "gone": services.add_candidate(lid, "Left Early", {"resume_analysis": ("withdrawn", 90)}, status="withdrawn"),
    }
    return ws, lid, ids


async def test_live_scores_before_the_listing_settles(client: AsyncClient, services: FakeServices) -> None:
    ws, lid, ids = setup_listing(services)
    r = await client.get(f"/v1/outcome/listings/{lid}", headers=auth("manager", workspace_id=ws))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "live" and [n["weight"] for n in body["nodes"]] == [25, 20, 30]
    rows = {row["application_id"]: row for row in body["candidates"]}
    asha = rows[ids["asha"]]
    assert asha["absolute"] == round((25 * 82 + 20 * 75 + 30 * 70) / 75, 1)
    assert (asha["coverage_done"], asha["coverage_total"]) == (3, 3) and asha["suggested"] == "shortlist"
    assert asha["relative"] == {"rank": 1, "pool_size": 1, "percentile": None, "pool_label": "Completed every step"}
    assert body["candidates"][0]["application_id"] == ids["asha"]
    assert body["candidates"][-1]["status"] == "withdrawn"
    # Another workspace sees nothing of it.
    other = await client.get(f"/v1/outcome/listings/{lid}", headers=auth("manager", workspace_id=uuid.uuid4()))
    assert other.status_code == 404


async def test_freeze_draft_edit_and_release_to_everyone_at_once(
        client: AsyncClient, services: FakeServices, db: Database, dispatcher: RecordingDispatcher) -> None:
    ws, lid, ids = setup_listing(services)
    manager = auth("manager", workspace_id=ws)
    cands = {k: services.candidate_id(lid, v) for k, v in ids.items()}

    await settle(db, lid, ws, 4)
    [req] = events(dispatcher, "outcome.drafts.requested")
    assert req.data == {"listing_id": str(lid)}
    rep = (await client.get(f"/v1/outcome/listings/{lid}", headers=manager)).json()
    assert rep["status"] == "drafting" and rep["pending"] == 3 and rep["frozen_at"]
    # Frozen: a new score after the freeze doesn't move anything.
    services.rows[lid][2]["stages"][0]["score"] = 99
    await settle(db, lid, ws, 4)  # a repeated event is a no-op
    rows = {r["application_id"]: r for r in (await client.get(f"/v1/outcome/listings/{lid}",
                                                               headers=manager)).json()["candidates"]}
    assert rows[ids["meera"]]["absolute"] == 55.0
    assert rows[ids["gone"]]["message_status"] is None  # withdrawn: no message

    # Nobody can read anything before release.
    for k in ("asha", "ravi", "meera"):
        r = await client.get(f"/v1/outcome/applications/{ids[k]}/mine", headers=auth("candidate", cands[k]))
        assert r.status_code == 404 and r.json()["code"] == "outcome_not_released"
    early = await client.post(f"/v1/outcome/listings/{lid}/release", headers=manager,
                              json={"confirm_title": "Backend engineer, payments"})
    assert early.status_code == 409 and early.json()["code"] == "drafts_pending"

    await drafts(db, lid, ws)
    [ready] = events(dispatcher, "outcome.ready")
    assert ready.data == {"listing_id": str(lid), "candidates": 3}
    [usage] = events(dispatcher, "ai.usage.recorded")
    assert usage.data["service"] == "outcome" and usage.data["items"][0]["task"] == "outcome_draft"
    rep = (await client.get(f"/v1/outcome/listings/{lid}", headers=manager)).json()
    assert rep["status"] == "ready" and rep["counts"] == {"shortlist": 1, "not_selected": 2}

    asha = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{ids['asha']}", headers=manager)).json()
    msg = asha["message"]
    assert msg["status"] == "drafted" and msg["decision"] == "shortlist"
    assert msg["body"].startswith("Hi Asha,") and "shortlisted" in msg["body"]
    assert msg["body"].rstrip().endswith("The hiring team at Acme")
    assert {c["ref"] for c in msg["citations"]} <= {e["ref"] for e in asha["evidence"]}
    assert any(c["used_in"] == "strengths" for c in msg["citations"])
    # The model never saw the name, a score or the rank.
    ravi = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{ids['ravi']}", headers=manager)).json()
    assert ravi["message"]["decision"] == "not_selected" and "won't be moving forward" in ravi["message"]["body"]
    assert any(c["used_in"] == "gaps" for c in ravi["message"]["citations"])

    # The manager writes their own text for Meera, and shortlists Ravi after all (drafted again).
    meera_text = "Hi Meera,\n\nThank you for applying. We won't be moving forward this time.\n\nAcme"
    r = await client.patch(f"/v1/outcome/listings/{lid}/candidates/{ids['meera']}", headers=manager,
                           json={"body": meera_text})
    assert r.status_code == 200 and r.json()["message"]["status"] == "edited"
    assert r.json()["message"]["ai_body"] != meera_text and r.json()["message"]["edited_at"]
    r = await client.patch(f"/v1/outcome/listings/{lid}/candidates/{ids['ravi']}", headers=manager,
                           json={"decision": "shortlist"})
    assert r.json()["message"]["status"] == "pending" and r.json()["report_status"] == "drafting"
    await drafts(db, lid, ws)
    ravi = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{ids['ravi']}", headers=manager)).json()
    assert ravi["message"]["decision"] == "shortlist" and "shortlisted" in ravi["message"]["body"]
    assert len(events(dispatcher, "outcome.ready")) == 1  # told once

    wrong = await client.post(f"/v1/outcome/listings/{lid}/release", headers=manager, json={"confirm_title": "x"})
    assert wrong.status_code == 400 and wrong.json()["code"] == "confirm_mismatch"
    r = await client.post(f"/v1/outcome/listings/{lid}/release", headers=manager,
                          json={"confirm_title": "  backend ENGINEER,  payments "})
    assert r.status_code == 200 and r.json() == {"released": 3}
    [released] = events(dispatcher, "outcome.released")
    assert {x["application_id"] for x in released.data["recipients"]} == {ids["asha"], ids["ravi"], ids["meera"]}
    assert set(json.dumps(released.data).split('"')) & {"shortlist", "not_selected", "absolute", "rank"} == set()

    # Everyone can read theirs now, and only theirs.
    seen = {}
    for k in ("asha", "ravi", "meera"):
        r = await client.get(f"/v1/outcome/applications/{ids[k]}/mine", headers=auth("candidate", cands[k]))
        assert r.status_code == 200, r.text
        seen[k] = r.json()
    assert seen["asha"]["decision"] == "shortlisted" and seen["meera"]["message"] == meera_text
    assert seen["meera"]["decision"] == "not_selected"
    assert seen["ravi"]["steps"] == [{"label": "Resume analysis", "reached": True},
                                     {"label": "Online assessment", "reached": True},
                                     {"label": "AI interview", "reached": False}]
    for view in seen.values():  # no score, rank or percentile anywhere in what a candidate gets
        text = json.dumps(view).lower()
        assert not any(w in text for w in ("rank", "percentile", "absolute", "pool", "score"))
    other = await client.get(f"/v1/outcome/applications/{ids['asha']}/mine", headers=auth("candidate", cands["ravi"]))
    assert other.status_code == 404

    again = await client.post(f"/v1/outcome/listings/{lid}/release", headers=manager,
                              json={"confirm_title": "Backend engineer, payments"})
    assert again.status_code == 409 and again.json()["code"] == "already_released"
    late = await client.patch(f"/v1/outcome/listings/{lid}/candidates/{ids['asha']}", headers=manager,
                              json={"body": "changed"})
    assert late.status_code == 409


async def test_candidates_cant_read_scores_or_unreleased_messages_even_in_the_database(
        services: FakeServices, db: Database, client: AsyncClient) -> None:
    """RLS, as the candidate's own role: final_reports (with the relative score) never; their message only after
    release; nobody else's ever."""
    ws, lid, ids = setup_listing(services)
    await settle(db, lid, ws, 4)
    await drafts(db, lid, ws)
    asha, ravi = services.candidate_id(lid, ids["asha"]), services.candidate_id(lid, ids["ravi"])

    def as_candidate(uid: uuid.UUID) -> dict[str, Any]:
        return {"sub": str(uid), "role": "candidate"}

    async with db.transaction(as_candidate(asha)) as tx:
        assert await tx.fetch_all("select * from final_reports") == []
        assert await tx.fetch_all("select * from reports") == []
        assert await tx.fetch_all("select * from messages") == []
    await client.post(f"/v1/outcome/listings/{lid}/release", headers=auth("manager", workspace_id=ws),
                      json={"confirm_title": "Backend engineer, payments"})
    async with db.transaction(as_candidate(asha)) as tx:
        assert await tx.fetch_all("select * from final_reports") == []
        mine = await tx.fetch_all("select application_id from messages")
        assert [str(m["application_id"]) for m in mine] == [ids["asha"]]
    async with db.transaction(as_candidate(ravi)) as tx:
        assert [str(m["application_id"]) for m in await tx.fetch_all("select application_id from messages")] == [
            ids["ravi"]]


async def test_a_spent_budget_waits_and_the_cron_drafts_later(
        client: AsyncClient, services: FakeServices, db: Database, gate: Gate,
        dispatcher: RecordingDispatcher) -> None:
    ws, lid, _ = setup_listing(services)
    await settle(db, lid, ws, 4)
    gate.allowed = False
    await drafts(db, lid, ws)
    rep = (await client.get(f"/v1/outcome/listings/{lid}", headers=auth("manager", workspace_id=ws))).json()
    assert rep["pending"] == 3 and events(dispatcher, "outcome.ready") == []
    gate.allowed = True
    out = await client.app.state.draft_waiting()  # type: ignore[attr-defined]
    assert out["drafted"] >= 3 and out["pending"] == 0
    assert len(events(dispatcher, "outcome.ready")) == 1


async def test_a_draft_that_leaks_a_rank_is_redrafted_then_falls_back_to_the_template(
        client: AsyncClient, services: FakeServices, db: Database) -> None:
    ws = uuid.uuid4()
    lid = services.add_listing(ws, nodes=("resume_analysis",))
    a = services.add_candidate(lid, "Asha Rao", {"resume_analysis": ("advanced", 82), "outcome": ("invited", None)})
    b = services.add_candidate(lid, "Ravi Kumar", {"resume_analysis": ("scored", 50)})
    leak = {"opening": "Thank you for applying. You ranked 2nd of 12 candidates with a score of 82%.",
            "strengths": [{"text": "Strong Python.", "refs": ["rs:py", "made:up"]}], "gaps": [],
            "closing": "Our AI reviewer liked you."}
    fine = {"opening": "Thank you for applying for this role. We won't be moving forward with your application.",
            "strengths": [{"text": "Your resume shows hands-on Python work.", "refs": ["rs:py", "made:up"]}],
            "gaps": [{"text": "An invented gap.", "refs": ["made:up"]}], "closing": "We wish you well."}
    await settle(db, lid, ws, 2)
    # Asha: leaks twice → the template. Ravi: leaks once, then a clean draft (with the unknown ref dropped).
    for d in (leak, leak, leak, fine):
        FakeChatModel.script(OutcomeDraft, d)
    await drafts(db, lid, ws)
    manager = auth("manager", workspace_id=ws)
    got = {}
    for app_id in (a, b):
        got[app_id] = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{app_id}",
                                        headers=manager)).json()["message"]
    statuses = sorted(m["status"] for m in got.values())
    assert statuses == ["drafted", "template"]
    template = next(m for m in got.values() if m["status"] == "template")
    assert "template_used" in template["flags"] and any("rank" in f for f in template["flags"])
    assert "2nd" not in template["body"] and "%" not in template["body"]
    drafted = next(m for m in got.values() if m["status"] == "drafted")
    assert [c["ref"] for c in drafted["citations"]] == ["rs:py"]  # unknown refs and uncited points dropped
    assert "An invented gap" not in drafted["body"]


async def test_a_stray_word_for_an_opening_or_closing_is_redrafted(
        client: AsyncClient, services: FakeServices, db: Database) -> None:
    ws = uuid.uuid4()
    lid = services.add_listing(ws, nodes=("resume_analysis",))
    a = services.add_candidate(lid, "Asha Rao", {"resume_analysis": ("scored", 50)})
    fine = {"opening": "Thank you for applying. We won't be moving forward with your application.",
            "strengths": [{"text": "Your resume shows hands-on Python work.", "refs": ["rs:py"]}], "gaps": [],
            "closing": "We wish you well."}
    await settle(db, lid, ws, 1)
    for d in ({**fine, "opening": "final", "closing": "final"}, fine):
        FakeChatModel.script(OutcomeDraft, d)
    await drafts(db, lid, ws)
    message = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{a}",
                                headers=auth("manager", workspace_id=ws))).json()["message"]
    assert message["status"] == "drafted"
    assert "final" not in message["body"] and "We wish you well." in message["body"]


async def test_a_listing_nobody_applied_to_has_no_outcome_step(
        client: AsyncClient, services: FakeServices, db: Database, dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    lid = services.add_listing(ws)
    await settle(db, lid, ws, 0)
    rep = (await client.get(f"/v1/outcome/listings/{lid}", headers=auth("manager", workspace_id=ws))).json()
    assert rep["status"] == "empty" and rep["candidates"] == []
    assert events(dispatcher, "outcome.drafts.requested") == []
    r = await client.post(f"/v1/outcome/listings/{lid}/release", headers=auth("manager", workspace_id=ws),
                          json={"confirm_title": "Backend engineer, payments"})
    assert r.status_code == 409 and r.json()["code"] == "no_candidates"


async def test_account_deletion_erases_the_name_and_the_feedback(
        client: AsyncClient, services: FakeServices, db: Database) -> None:
    ws, lid, ids = setup_listing(services)
    await settle(db, lid, ws, 4)
    await drafts(db, lid, ws)
    uid = services.candidate_id(lid, ids["asha"])
    await deliver(db, "erase-outcomes", "user.deleted", {"user_id": str(uid)}, None, source="identity")
    got = (await client.get(f"/v1/outcome/listings/{lid}/candidates/{ids['asha']}",
                            headers=auth("manager", workspace_id=ws))).json()
    assert got["candidate"]["candidate_name"] == "" and got["message"]["body"] == ""


async def test_candidates_page_in_one_order_live_and_frozen(
        client: AsyncClient, services: FakeServices, db: Database) -> None:
    ws, lid, ids = setup_listing(services)
    ids["early"] = services.add_candidate(lid, "Bela Sen", {"resume_analysis": ("submitted", None)})
    ids["tied"] = services.add_candidate(lid, "Arun Das", {"resume_analysis": ("scored", 55)}, strong=False)
    manager, url = auth("manager", workspace_id=ws), f"/v1/outcome/listings/{lid}"
    order = [ids[k] for k in ("asha", "ravi", "tied", "meera", "early", "gone")]

    async def pages() -> list[str]:
        seen = []
        for n in (1, 2, 3):
            body = (await client.get(f"{url}/candidates", params={"page": n, "page_size": 2}, headers=manager)).json()
            assert (body["page"], body["page_size"], body["total"], len(body["items"])) == (n, 2, 6, 2)
            seen += [r["application_id"] for r in body["items"]]
        return seen

    assert await pages() == order
    live = (await client.get(f"{url}/summary", headers=manager)).json()
    assert live["status"] == "live" and "candidates" not in live
    await settle(db, lid, ws, 6)
    assert await pages() == order
    last = (await client.get(f"{url}/candidates", params={"page": 9, "page_size": 4}, headers=manager)).json()
    assert last["page"] == 2 and last["items"][-1]["decision"] is None

    # The older report says the same, all at once.
    report = (await client.get(url, headers=manager)).json()
    assert [r["application_id"] for r in report.pop("candidates")] == order
    assert report == (await client.get(f"{url}/summary", headers=manager)).json()
    assert report["counts"] == {"shortlist": 1, "not_selected": 4} and report["pending"] == 5

    # Each message leads to the next in the table's order. Whoever withdrew gets none.
    queue = [(await client.get(f"{url}/candidates/{i}", headers=manager)).json()["queue"] for i in order]
    assert [(q["place"], q["total"]) for q in queue[:-1]] == [(n, 5) for n in range(1, 6)] and queue[-1] is None
    assert [q["next"] and q["next"]["application_id"] for q in queue[:-1]] == [*order[1:5], None]
    assert [q["previous"] and q["previous"]["application_id"] for q in queue[:-1]] == [None, *order[:4]]
    assert queue[0]["next"]["candidate_name"] == "Ravi Kumar"

    other = auth("manager", workspace_id=uuid.uuid4())
    assert (await client.get(f"{url}/candidates", headers=other)).status_code == 404


async def test_analytics_reads_frozen_decisions_without_names_or_ranks(
        client: AsyncClient, services: FakeServices, db: Database) -> None:
    from hirevine_core.auth import issue_service_token

    from app.config import Settings
    from tests.conftest import ANALYTICS_SVC

    ws, lid, ids = setup_listing(services)
    await settle(db, lid, ws, 4)
    tok = issue_service_token(Settings().model_copy(update={"service_name": "analytics",
                                                            "service_signing_key": ANALYTICS_SVC.private_pem}),
                              "outcome")
    assert (await client.post("/internal/decisions", json={"listing_ids": [str(lid)]})).status_code == 401
    r = await client.post("/internal/decisions", json={"listing_ids": [str(lid)]},
                          headers={"authorization": f"Bearer {tok}"})
    assert r.status_code == 200, r.text
    many = {"listing_ids": [str(uuid.uuid4()) for _ in range(201)]}
    refused = await client.post("/internal/decisions", json=many, headers={"authorization": f"Bearer {tok}"})
    assert refused.status_code == 422  # never answered in part
    rows = {row["application_id"]: row for row in r.json()["rows"]}
    assert len(rows) == 4 and set(next(iter(rows.values()))) == {"listing_id", "application_id", "decision",
                                                                 "absolute", "released"}
    assert rows[ids["gone"]]["decision"] is None  # withdrawn: no decision
    assert rows[ids["asha"]]["decision"] == "shortlist" and rows[ids["asha"]]["absolute"] is not None
    assert not any(row["released"] for row in rows.values())
