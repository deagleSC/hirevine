from __future__ import annotations

import asyncio
import uuid
from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_pipeline import default_pipeline
from hirevine_testing import new_keypair, rls_gaps

from app.config import Settings
from tests.conftest import ADMIN_SVC, URLS, auth, builder_token

JD = ("We are hiring a backend engineer to build our payments platform in Python and PostgreSQL. "
      "You will design APIs, own reliability and mentor two engineers.")


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "listing") == []


async def new_listing(client: AsyncClient, headers: dict[str, str], **fields: Any) -> dict[str, Any]:
    body = {"title": "Backend engineer", "description": JD, "location": "Bengaluru", "seniority": "senior"} | fields
    r = await client.post("/v1/listing/listings", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def internal_create(client: AsyncClient, settings: Settings, ws: uuid.UUID, thread: uuid.UUID,
                          **extra: Any) -> httpx.Response:
    body = {"workspace_id": str(ws), "actor_id": str(uuid.uuid4()), "thread_id": str(thread),
            "title": "Backend engineer", "description": JD, "location": "Pune", "seniority": "mid",
            "definition": default_pipeline().model_dump(mode="json")} | extra
    return await client.post("/internal/listings", json=body, headers=builder_token(settings))


async def test_form_listing_starts_as_a_draft_with_five_steps(client: AsyncClient) -> None:
    listing = await new_listing(client, auth("manager"))
    assert listing["status"] == "draft" and listing["current_version"] == 1
    assert [n["type"] for n in listing["pipeline"]["definition"]["nodes"]] == [
        "resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
    assert listing["can_publish"] is True and listing["blockers"] == []


async def test_candidates_cannot_use_listings_and_workspaces_are_isolated(client: AsyncClient) -> None:
    assert (await client.get("/v1/listing/listings", headers=auth("candidate"))).status_code == 403
    listing = await new_listing(client, auth("manager"))
    other = await client.get(f"/v1/listing/listings/{listing['id']}", headers=auth("manager"))
    assert other.status_code == 404


async def test_list_pages_by_newest(client: AsyncClient) -> None:
    headers = auth("manager", uuid.uuid4())
    ids = [(await new_listing(client, headers, title=f"Role {i}"))["id"] for i in range(3)]
    page = (await client.get("/v1/listing/listings?limit=2", headers=headers)).json()
    assert [i["id"] for i in page["items"]] == ids[::-1][:2] and page["next_cursor"]
    rest = (await client.get(f"/v1/listing/listings?limit=2&cursor={page['next_cursor']}", headers=headers)).json()
    assert [i["id"] for i in rest["items"]] == [ids[0]] and rest["next_cursor"] is None


async def test_listings_made_at_the_same_moment_are_not_skipped(client: AsyncClient, db: Database) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    ids = {(await new_listing(client, headers, title=f"Role {i}"))["id"] for i in range(3)}
    async with db.transaction() as tx:
        await tx.execute("update jobs set created_at = now() where workspace_id = :w", {"w": ws})
    seen, cursor = [], ""
    for _ in ids:
        page = (await client.get(f"/v1/listing/listings?limit=1&cursor={cursor}", headers=headers)).json()
        seen += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
    assert len(seen) == 3 and set(seen) == ids and cursor is None


async def test_listings_can_be_asked_for_by_id(client: AsyncClient, settings: Settings) -> None:
    headers, others = auth("manager", uuid.uuid4()), auth("manager", uuid.uuid4())
    mine = [(await new_listing(client, headers, title=f"Role {i}"))["id"] for i in range(3)]
    theirs = (await new_listing(client, others, title="Elsewhere"))["id"]
    # All in one page whatever the limit, and only the caller's own.
    page = (await client.get("/v1/listing/listings", params={"ids": [mine[0], mine[2], theirs], "limit": 1},
                             headers=headers)).json()
    assert [i["id"] for i in page["items"]] == [mine[2], mine[0]] and page["next_cursor"] is None
    admin = builder_token(settings, ADMIN_SVC, "admin")
    page = (await client.get("/internal/admin/listings", params={"ids": [mine[0], theirs]}, headers=admin)).json()
    assert {i["id"] for i in page["items"]} == {mine[0], theirs}  # drafts too
    r = await client.get("/v1/listing/listings", params={"ids": [str(uuid.uuid4())] * 101}, headers=headers)
    assert r.status_code == 422


async def test_admin_pages_through_listings(client: AsyncClient, settings: Settings, db: Database) -> None:
    ws = uuid.uuid4()
    headers, admin = auth("manager", ws), builder_token(settings, ADMIN_SVC, "admin")
    ids = {(await new_listing(client, headers, title=f"Paged {i}"))["id"] for i in range(3)}
    async with db.transaction() as tx:
        await tx.execute("update jobs set created_at = now() where workspace_id = :w", {"w": ws})
    seen, cursor = [], ""
    for _ in ids:
        page = (await client.get("/internal/admin/listings", headers=admin,
                                 params={"workspace_id": str(ws), "limit": 1, "cursor": cursor})).json()
        seen += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
    assert len(seen) == 3 and set(seen) == ids and cursor is None


async def test_a_page_link_we_did_not_make_is_refused(client: AsyncClient) -> None:
    for path in ("/v1/listing/listings", "/v1/listing/public/listings"):
        r = await client.get(path, params={"cursor": "9" * 30}, headers=auth("manager", uuid.uuid4()))
        assert (r.status_code, r.json()["code"]) == (400, "bad_cursor")


async def test_internal_create_is_for_builder_only_and_idempotent_per_thread(client: AsyncClient,
                                                                             settings: Settings) -> None:
    ws, thread = uuid.uuid4(), uuid.uuid4()
    first = await internal_create(client, settings, ws, thread)
    again = await internal_create(client, settings, ws, thread, title="Something else")
    assert first.status_code == again.status_code == 201
    assert first.json()["id"] == again.json()["id"] and again.json()["title"] == "Backend engineer"
    assert first.json()["builder_thread_id"] == str(thread)
    admin = settings.model_copy(update={"service_trusted_keys": "{}"})
    r = await client.post("/internal/listings", json={}, headers=builder_token(admin, ADMIN_SVC, "admin"))
    assert r.status_code == 403
    forged = builder_token(settings, new_keypair("x"))
    assert (await client.post("/internal/listings", json={}, headers=forged)).status_code == 401


async def test_policy_flags_block_publish_until_edited_or_confirmed(client: AsyncClient, settings: Settings) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    model_flag = {"field": "description", "quote": "digital native", "category": "age", "reason": "r",
                  "suggestion": "s", "source": "model"}
    stale_flag = model_flag | {"quote": "not in the text"}
    created = await internal_create(client, settings, ws, uuid.uuid4(),
                                    description=JD + " Male candidates preferred. Ideally a digital native.",
                                    policy_flags=[model_flag, stale_flag])
    listing = created.json()
    quotes = [f["quote"] for f in listing["policy"]["open"]]
    assert sorted(quotes) == ["Male candidates", "digital native"]
    assert listing["can_publish"] is False and listing["blockers"][0]["code"] == "policy_flags_open"
    r = await client.post(f"/v1/listing/listings/{listing['id']}/publish", headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "publish_blocked"

    # Edit one line away; confirm the other (with a reason).
    r = await client.patch(f"/v1/listing/listings/{listing['id']}", headers=headers,
                           json={"description": JD + " Ideally a digital native."})
    assert [f["quote"] for f in r.json()["policy"]["open"]] == ["digital native"]
    key = r.json()["policy"]["open"][0]["key"]
    short = await client.post(f"/v1/listing/listings/{listing['id']}/policy/confirm", headers=headers,
                              json={"key": key, "reason": "no"})
    assert short.status_code == 422
    r = await client.post(f"/v1/listing/listings/{listing['id']}/policy/confirm", headers=headers,
                          json={"key": key, "reason": "The role builds tools for first-time phone users"})
    assert r.status_code == 200 and r.json()["policy"]["open"] == [] and r.json()["can_publish"] is True
    assert r.json()["policy"]["confirmed"][0]["quote"] == "digital native"


async def test_pipeline_text_is_checked_too(client: AsyncClient) -> None:
    headers = auth("manager", uuid.uuid4())
    listing = await new_listing(client, headers)
    defn = listing["pipeline"]["definition"]
    defn["nodes"][3]["context"] = "Only consider candidates under 30 years old"
    r = await client.put(f"/v1/listing/listings/{listing['id']}/pipeline", headers=headers,
                         json={"base_version": 1, "definition": defn})
    assert r.status_code == 200
    [flag] = r.json()["listing"]["policy"]["open"]
    assert flag["field"] == "ai_interview.context" and flag["category"] == "age"


async def test_form_save_versions_and_conflicts(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    headers = auth("manager", uuid.uuid4())
    listing = await new_listing(client, headers)
    defn = listing["pipeline"]["definition"]
    url = f"/v1/listing/listings/{listing['id']}/pipeline"
    same = await client.put(url, headers=headers, json={"base_version": 1, "definition": defn})
    assert same.json()["changed"] is False and same.json()["listing"]["current_version"] == 1

    defn["nodes"][2]["time_limit_minutes"] = 45
    defn["nodes"] = [n for n in defn["nodes"] if n["type"] != "take_home"]
    r = await client.put(url, headers=headers, json={"base_version": 1, "definition": defn})
    body = r.json()
    assert r.status_code == 200 and body["changed"] and body["listing"]["current_version"] == 2
    assert "Remove the take-home assignment step" in body["changes"]
    assert "Online assessment: time limit (minutes) 30 → 45" in body["changes"]
    [event] = [e for e in dispatcher.sent if e.type == "pipeline.versioned"]
    assert event.data["version"] == 2 and event.data["source"] == "form"

    stale = await client.put(url, headers=headers, json={"base_version": 1, "definition": defn})
    assert stale.status_code == 409 and stale.json()["code"] == "version_conflict"
    assert stale.json()["current_version"] == 2

    bad = [n for n in defn["nodes"] if n["type"] != "resume_analysis"]
    r = await client.put(url, headers=headers, json={"base_version": 2, "definition": {"nodes": bad}})
    assert r.status_code == 422

    versions = (await client.get(f"/v1/listing/listings/{listing['id']}/versions", headers=headers)).json()
    assert [(v["version"], v["source"]) for v in versions["items"]] == [(2, "form"), (1, "draft")]
    assert versions["next_cursor"] is None
    pages = f"/v1/listing/listings/{listing['id']}/versions?limit=1&cursor="
    page = (await client.get(pages, headers=headers)).json()
    assert [v["version"] for v in page["items"]] == [2] and page["next_cursor"]
    page = (await client.get(pages + page["next_cursor"], headers=headers)).json()
    assert [v["version"] for v in page["items"]] == [1] and page["next_cursor"] is None
    for cursor in ("abc", "-1", "9" * 30):
        r = await client.get(pages + cursor, headers=headers)
        assert (r.status_code, r.json()["code"]) == (400, "bad_cursor")


async def test_chat_patch_applies_once_and_checks_the_base_version(client: AsyncClient, settings: Settings) -> None:
    ws = uuid.uuid4()
    listing = (await internal_create(client, settings, ws, uuid.uuid4())).json()
    url = f"/internal/listings/{listing['id']}/patches"
    patch = {"workspace_id": str(ws), "actor_id": str(uuid.uuid4()), "patch_id": str(uuid.uuid4()),
             "base_version": 1, "operations": [{"op": "remove_node", "node": "take_home"}],
             "changes": ["Remove the take-home assignment step"]}
    first = await client.post(url, json=patch, headers=builder_token(settings))
    again = await client.post(url, json=patch, headers=builder_token(settings))
    assert first.status_code == again.status_code == 200
    assert first.json()["applied"] is True and first.json()["version"] == 2
    assert again.json()["applied"] is False and again.json()["version"] == 2

    stale = await client.post(url, json=patch | {"patch_id": str(uuid.uuid4())}, headers=builder_token(settings))
    assert stale.status_code == 409 and stale.json()["code"] == "version_conflict"
    invalid = patch | {"patch_id": str(uuid.uuid4()), "base_version": 2,
                       "operations": [{"op": "update_take_home", "deadline_days": 3}]}
    r = await client.post(url, json=invalid, headers=builder_token(settings))
    assert r.status_code == 422 and r.json()["code"] == "patch_invalid"
    got = await client.get(f"/internal/listings/{listing['id']}?workspace_id={ws}", headers=builder_token(settings))
    assert got.json()["current_version"] == 2
    # Another workspace can't reach it, even through the builder.
    other = await client.get(f"/internal/listings/{listing['id']}?workspace_id={uuid.uuid4()}",
                             headers=builder_token(settings))
    assert other.status_code == 404


async def test_a_chat_patch_arriving_twice_at_once_is_not_a_conflict(client: AsyncClient, settings: Settings,
                                                                     db: Database) -> None:
    """The builder's direct call and the approval event can overlap: both wait for the listing, and the second
    gets the version the first one made."""
    ws = uuid.uuid4()
    listing = (await internal_create(client, settings, ws, uuid.uuid4())).json()
    url = f"/internal/listings/{listing['id']}/patches"
    patch = {"workspace_id": str(ws), "actor_id": str(uuid.uuid4()), "patch_id": str(uuid.uuid4()),
             "base_version": 1, "operations": [{"op": "remove_node", "node": "take_home"}], "changes": ["x"]}
    async with db.transaction() as tx:
        await tx.execute("select id from listing.jobs where id = :id for update", {"id": uuid.UUID(listing["id"])})
        both = [asyncio.create_task(client.post(url, json=patch, headers=builder_token(settings))) for _ in range(2)]
        await asyncio.sleep(0.5)
    results = await asyncio.gather(*both)
    assert [r.status_code for r in results] == [200, 200], [r.text for r in results]
    assert sorted(r.json()["applied"] for r in results) == [False, True]
    assert {r.json()["version"] for r in results} == {2}


async def test_publish_saga(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    a, b, c = [await new_listing(client, headers, title=t) for t in ("A", "B", "C")]
    r = await client.post(f"/v1/listing/listings/{a['id']}/publish", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "published" and r.json()["published_version"] == 1
    [event] = [e for e in dispatcher.sent if e.type == "listing.published"]
    assert event.data == {"listing_id": a["id"], "version": 1} and event.workspace_id == ws
    again = await client.post(f"/v1/listing/listings/{a['id']}/publish", headers=headers)
    assert again.status_code == 200 and len([e for e in dispatcher.sent if e.type == "listing.published"]) == 1

    assert (await client.post(f"/v1/listing/listings/{b['id']}/publish", headers=headers)).status_code == 200
    third = await client.post(f"/v1/listing/listings/{c['id']}/publish", headers=headers)
    assert third.status_code == 409 and third.json()["code"] == "plan_limit"
    assert third.json()["title"] == "Your plan allows 2 listings" and third.json()["listings_quota"] == 2
    kept = (await client.get(f"/v1/listing/listings/{c['id']}", headers=headers)).json()
    assert kept["status"] == "draft"

    # A published listing no longer changes: candidates apply to the pipeline as it was published.
    defn = a["pipeline"]["definition"]
    defn["nodes"][0]["threshold"] = 70
    saved = await client.put(f"/v1/listing/listings/{a['id']}/pipeline", headers=headers,
                             json={"base_version": 1, "definition": defn})
    assert saved.status_code == 409 and saved.json()["code"] == "listing_published"


async def test_two_free_slots_hold_under_concurrency(client: AsyncClient) -> None:
    headers = auth("manager", uuid.uuid4())
    drafts = [await new_listing(client, headers, title=f"R{i}") for i in range(5)]
    results = await asyncio.gather(*(client.post(f"/v1/listing/listings/{d['id']}/publish", headers=headers)
                                     for d in drafts))
    assert sorted(r.status_code for r in results) == [200, 200, 409, 409, 409]


async def test_failed_publish_releases_the_reservation(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.repo import listings as repo

    headers = auth("manager", uuid.uuid4())
    drafts = [await new_listing(client, headers, title=t) for t in ("A", "B", "C")]

    async def boom(tx: Any, job_id: uuid.UUID, company: str = "") -> None:
        raise RuntimeError("database went away")

    with monkeypatch.context() as m:
        m.setattr(repo, "mark_published", boom)
        with pytest.raises(RuntimeError):  # a 500 from a real server; the test transport re-raises it
            await client.post(f"/v1/listing/listings/{drafts[0]['id']}/publish", headers=headers)
    # The failed listing's slot was released, so two others still fit.
    for d in drafts[1:]:
        assert (await client.post(f"/v1/listing/listings/{d['id']}/publish", headers=headers)).status_code == 200


async def test_approved_patch_event_applies_once(client: AsyncClient, settings: Settings, db: Database,
                                                 monkeypatch: pytest.MonkeyPatch) -> None:
    from app.events import consumers

    ws = uuid.uuid4()
    listing = (await internal_create(client, settings, ws, uuid.uuid4())).json()
    patch_id = uuid.uuid4()
    calls: list[str] = []

    async def fake_call(s: Any, service: str, base: str, method: str, path: str, **kw: Any) -> httpx.Response:
        calls.append(path)
        return httpx.Response(200, json={"operations": [{"op": "update_assessment", "time_limit_minutes": 45}],
                                         "changes": ["Set the online assessment time limit (minutes) to 45"],
                                         "actor_id": str(uuid.uuid4())}, request=httpx.Request(method, base + path))

    monkeypatch.setattr(consumers, "call_internal", fake_call)
    event = Envelope.new(type="pipeline.patch.approved", source="builder", subject=listing["id"], workspace_id=ws,
                         data={"listing_id": listing["id"], "patch_id": patch_id, "base_version": 1})
    results = await asyncio.gather(*(handle(db, consumers.apply_approved_patch, event) for _ in range(3)))
    assert sorted(results) == [False, False, True]
    assert calls == [f"/internal/patches/{patch_id}"]
    got = (await client.get(f"/internal/listings/{listing['id']}?workspace_id={ws}",
                            headers=builder_token(settings))).json()
    assert got["current_version"] == 2
    oa = next(n for n in got["definition"]["nodes"] if n["type"] == "online_assessment")
    assert oa["time_limit_minutes"] == 45


async def test_public_board_shows_published_listings_only_and_searches(client: AsyncClient) -> None:
    headers = auth("manager", uuid.uuid4())
    draft = await new_listing(client, headers, title="Hidden draft zebra")
    live = await new_listing(client, headers, title="Data engineer zebra", location="Pune")
    assert (await client.post(f"/v1/listing/listings/{live['id']}/publish", headers=headers)).status_code == 200
    board = (await client.get("/v1/listing/public/listings", params={"q": "zebra"})).json()
    assert [i["id"] for i in board["items"]] == [live["id"]]
    assert (await client.get("/v1/listing/public/listings", params={"q": "zebra mumbai"})).json()["items"] == []
    page = (await client.get(f"/v1/listing/public/listings/{live['id']}")).json()
    assert page["open"] is True and page["title"] == "Data engineer zebra"
    assert [s["type"] for s in page["steps"]] == ["resume_analysis", "take_home", "online_assessment", "ai_interview",
                                                  "outcome"]
    assert "threshold" not in str(page["steps"])
    assert (await client.get(f"/v1/listing/public/listings/{draft['id']}")).status_code == 404


async def test_service_view_is_for_application_screening_and_notification(client: AsyncClient,
                                                                          settings: Settings) -> None:
    from tests.conftest import APPLICATION_SVC

    listing = await new_listing(client, auth("manager"))
    ok = builder_token(settings, APPLICATION_SVC, "application")
    r = await client.get(f"/internal/listings/{listing['id']}/service-view", headers=ok)
    assert r.status_code == 200 and r.json()["version"] == 1 and r.json()["status"] == "draft"
    assert r.json()["definition"]["nodes"][0]["type"] == "resume_analysis"
    assert (await client.get(f"/internal/listings/{listing['id']}/service-view?version=9",
                             headers=builder_token(settings, APPLICATION_SVC, "application"))).status_code == 404
    # The builder is not allowed this route.
    r = await client.get(f"/internal/listings/{listing['id']}/service-view", headers=builder_token(settings))
    assert r.status_code == 403


async def test_admin_hides_and_restores_a_listing(client: AsyncClient, settings: Settings,
                                                  dispatcher: RecordingDispatcher) -> None:
    from tests.conftest import APPLICATION_SVC

    ws = uuid.uuid4()
    headers = auth("manager", ws)
    live = await new_listing(client, headers, title="Scam role quokka")
    await client.post(f"/v1/listing/listings/{live['id']}/publish", headers=headers)
    admin = builder_token(settings, ADMIN_SVC, "admin")
    found = (await client.get("/internal/admin/listings?q=quokka", headers=admin)).json()["items"]
    assert [f["id"] for f in found] == [live["id"]] and found[0]["hidden"] is False

    dispatcher.sent.clear()
    body = {"action": "hide", "reason": "Asks candidates for a fee", "actor_id": str(uuid.uuid4())}
    r = await client.post(f"/internal/admin/listings/{live['id']}/moderation", headers=admin, json=body)
    assert r.status_code == 200 and r.json()["hidden"] and r.json()["hidden_reason"] == "Asks candidates for a fee"
    again = await client.post(f"/internal/admin/listings/{live['id']}/moderation", headers=admin, json=body)
    assert again.status_code == 200
    assert [(e.type, e.data["action"]) for e in dispatcher.sent] == [("listing.moderated", "hide")]

    # Off the board, no public page, closed to applications, and the manager sees why
    assert (await client.get("/v1/listing/public/listings", params={"q": "quokka"})).json()["items"] == []
    assert (await client.get(f"/v1/listing/public/listings/{live['id']}")).status_code == 404
    view = (await client.get(f"/internal/listings/{live['id']}/service-view",
                             headers=builder_token(settings, APPLICATION_SVC, "application"))).json()
    assert view["hidden"] is True
    mine = (await client.get(f"/v1/listing/listings/{live['id']}", headers=headers)).json()
    assert mine["hidden"] is True and mine["hidden_reason"] == "Asks candidates for a fee"
    found = (await client.get("/internal/admin/listings?hidden=true&q=quokka", headers=admin)).json()["items"]
    assert found[0]["hidden"]

    r = await client.post(f"/internal/admin/listings/{live['id']}/moderation", headers=admin,
                          json=body | {"action": "restore", "reason": "Fee removed after review"})
    assert r.json()["hidden"] is False
    assert len((await client.get("/v1/listing/public/listings", params={"q": "quokka"})).json()["items"]) == 1
    # Only the admin service moderates
    r = await client.post(f"/internal/admin/listings/{live['id']}/moderation", headers=builder_token(settings),
                          json=body)
    assert r.status_code == 403


async def test_first_application_locks_the_listing_and_its_pipeline(client: AsyncClient, settings: Settings,
                                                                     db: Database) -> None:
    from app.events import consumers

    ws = uuid.uuid4()
    headers = auth("manager", ws)
    listing = await new_listing(client, headers)
    assert listing["locked"] is False
    event = Envelope.new(type="application.submitted", source="application", subject=uuid.uuid4(), workspace_id=ws,
                         data={"application_id": uuid.uuid4(), "listing_id": listing["id"],
                               "candidate_id": uuid.uuid4(), "resume_id": uuid.uuid4(), "pipeline_version": 1})
    assert await handle(db, consumers.lock_on_first_application, event)
    got = (await client.get(f"/v1/listing/listings/{listing['id']}", headers=headers)).json()
    assert got["locked"] is True

    defn = got["pipeline"]["definition"]
    defn["nodes"] = [n for n in defn["nodes"] if n["type"] != "take_home"]
    r = await client.put(f"/v1/listing/listings/{listing['id']}/pipeline", headers=headers,
                         json={"base_version": 1, "definition": defn})
    assert r.status_code == 409 and r.json()["code"] == "listing_locked"
    r = await client.patch(f"/v1/listing/listings/{listing['id']}", headers=headers, json={"title": "New title"})
    assert r.status_code == 409 and r.json()["code"] == "listing_locked"
    patch = {"workspace_id": str(ws), "actor_id": str(uuid.uuid4()), "patch_id": str(uuid.uuid4()),
             "base_version": 1, "operations": [{"op": "remove_node", "node": "take_home"}],
             "changes": ["Remove the take-home"]}
    r = await client.post(f"/internal/listings/{listing['id']}/patches", json=patch, headers=builder_token(settings))
    assert r.status_code == 409 and r.json()["code"] == "listing_locked"
    assert (await client.get(f"/v1/listing/listings/{listing['id']}", headers=headers)).json()["current_version"] == 1


async def test_close_waits_or_stops_and_leaves_the_board(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    a = await new_listing(client, headers, title="Closing role")
    draft = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers, json={})
    assert draft.status_code == 409 and draft.json()["code"] == "listing_draft"
    assert (await client.post(f"/v1/listing/listings/{a['id']}/publish", headers=headers)).status_code == 200

    past = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers,
                             json={"mode": "wait", "cutoff_at": "2020-01-01T00:00:00Z"})
    assert past.status_code == 400 and past.json()["code"] == "cutoff_in_past"
    far = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers,
                            json={"mode": "wait", "cutoff_at": "2099-01-01T00:00:00Z"})
    assert far.status_code == 400 and far.json()["code"] == "cutoff_too_far"

    r = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers, json={"mode": "wait"})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "closed" and body["close_mode"] == "wait" and body["closed_at"]
    assert body["close_cutoff_at"] > body["closed_at"]
    [event] = [e for e in dispatcher.sent if e.type == "listing.closed"]
    assert event.data["mode"] == "wait" and event.data["cutoff_at"] and event.workspace_id == ws

    # Off the board, and its public page says it takes no applications.
    board = (await client.get("/v1/listing/public/listings")).json()["items"]
    assert a["id"] not in [i["id"] for i in board]
    page = (await client.get(f"/v1/listing/public/listings/{a['id']}")).json()
    assert page["open"] is False

    again = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers, json={"mode": "wait"})
    assert again.status_code == 409 and again.json()["code"] == "listing_closed"
    # Stop waiting: switches to stop once, and says so with another event.
    stop = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers, json={"mode": "stop"})
    assert stop.status_code == 200 and stop.json()["close_mode"] == "stop" and stop.json()["close_cutoff_at"] is None
    assert stop.json()["closed_at"] == body["closed_at"]
    events = [e for e in dispatcher.sent if e.type == "listing.closed"]
    assert [e.data["mode"] for e in events] == ["wait", "stop"]
    assert (await client.post(f"/v1/listing/listings/{a['id']}/close", headers=headers,
                              json={"mode": "stop"})).status_code == 409

    # Another workspace can't close it.
    other = await client.post(f"/v1/listing/listings/{a['id']}/close", headers=auth("manager", uuid.uuid4()),
                              json={"mode": "stop"})
    assert other.status_code == 404


async def test_a_flagged_line_can_take_the_suggested_edit(client: AsyncClient) -> None:
    headers = auth("manager")
    listing = await new_listing(client, headers, description=f"{JD}\n- 5+ years of Python\n- Native English speaker\n"
                                                             "- Age below 30 years")
    edits = {f["quote"]: f["fix"] for f in listing["policy"]["open"]}
    assert edits["Native English speaker"] == {"before": "Native English speaker", "after": "Fluent English speaker"}
    assert edits["Age below 30 years"] == {"before": "Age below 30 years", "after": ""}
    url = f"/v1/listing/listings/{listing['id']}/policy/fix"
    for f in listing["policy"]["open"]:
        r = await client.post(url, json={"key": f["key"]}, headers=headers)
        assert r.status_code == 200, r.text
    after = r.json()
    assert after["description"] == f"{JD}\n- 5+ years of Python\n- Fluent English speaker"
    assert after["can_publish"] is True
    assert (await client.post(url, json={"key": f["key"]}, headers=headers)).status_code == 404


async def test_undo_restores_the_version_before(client: AsyncClient, settings: Settings) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    listing = await new_listing(client, headers)
    url = f"/internal/listings/{listing['id']}"
    who = {"workspace_id": str(ws), "actor_id": str(uuid.uuid4())}
    r = await client.post(f"{url}/undo", json=who | {"version": 1}, headers=builder_token(settings))
    assert r.status_code == 409 and r.json()["code"] == "nothing_to_undo"
    r = await client.post(f"{url}/patches", headers=builder_token(settings), json=who | {
        "patch_id": str(uuid.uuid4()), "base_version": 1, "operations": [{"op": "remove_node", "node": "take_home"}]})
    assert r.json()["version"] == 2
    r = await client.post(f"{url}/undo", json=who | {"version": 1}, headers=builder_token(settings))
    assert r.status_code == 409 and r.json()["code"] == "version_conflict"
    r = await client.post(f"{url}/undo", json=who | {"version": 2}, headers=builder_token(settings))
    assert r.status_code == 200 and r.json()["version"] == 3
    now = (await client.get(f"/v1/listing/listings/{listing['id']}", headers=headers)).json()
    assert now["pipeline"]["definition"] == listing["pipeline"]["definition"]
    assert now["pipeline"]["changes"] == ["Undo version 2"]
