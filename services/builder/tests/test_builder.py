from __future__ import annotations

import asyncio
import io
import uuid
from typing import Any

import docx
import pytest
from httpx import AsyncClient

from hirevine_ai.fake import FakeChatModel
from hirevine_core.db import Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import new_keypair, rls_gaps

from app.config import Settings
from app.graphs import policy_check
from app.graphs.schemas import InputKind, PatchProposal, PolicyFindings
from tests.conftest import URLS, FakeListing, auth, chunks, service_token

JD = """Senior Backend Engineer

We are hiring a Senior Backend Engineer in Bengaluru to build our payments platform. You will design REST APIs
in Python and FastAPI, own PostgreSQL performance, run services on AWS with Docker, and mentor two engineers.

Requirements: 5+ years of backend experience with Python and PostgreSQL. Experience with Kafka is a plus."""


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "builder") == []


async def new_thread(client: AsyncClient, headers: dict[str, str], **body: Any) -> dict[str, Any]:
    r = await client.post("/v1/builder/threads", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def say(client: AsyncClient, headers: dict[str, str], thread_id: str, text: str) -> list[Any]:
    r = await client.post(f"/v1/builder/threads/{thread_id}/messages", json={"text": text},
                          headers=headers | {"idempotency-key": str(uuid.uuid4())})
    assert r.status_code == 200, r.text
    assert r.headers["x-vercel-ai-ui-message-stream"] == "v1"
    assert r.headers["content-type"].startswith("text/event-stream")
    return chunks(r.text)


def reply_text(stream: list[Any]) -> str:
    return "".join(c["delta"] for c in stream if isinstance(c, dict) and c["type"] == "text-delta")


def parts(stream: list[Any], kind: str) -> list[Any]:
    return [c for c in stream if isinstance(c, dict) and c["type"] == kind]


async def test_not_a_jd_asks_for_one_and_creates_nothing(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    stream = await say(client, headers, thread["id"], "hi there")
    assert stream[0]["type"] == "start" and stream[-1] == "[DONE]" and stream[-2] == {"type": "finish"}
    assert "job description" in reply_text(stream)
    assert listing.calls == [] and parts(stream, "data-listing") == []

    # A long text that isn't a JD goes to the model, which says so.
    FakeChatModel.script(InputKind, {"kind": "not_job_description", "reply": "That reads like a resume."})
    stream = await say(client, headers, thread["id"], "Priya Sharma. Software engineer. " * 10)
    assert reply_text(stream) == "That reads like a resume." and listing.calls == []


async def test_jd_becomes_a_draft_listing_with_five_steps(client: AsyncClient, listing: FakeListing) -> None:
    ws = uuid.uuid4()
    headers = auth(ws)
    thread = await new_thread(client, headers)
    stream = await say(client, headers, thread["id"], JD)
    steps = [c["data"] for c in parts(stream, "data-step") if c["data"]["status"] == "done"]
    assert [s["node"] for s in steps] == ["classify_input", "draft_listing", "draft_pipeline", "policy_check",
                                          "create_listing"]
    [created] = parts(stream, "data-listing")
    stored = listing.listings[uuid.UUID(created["data"]["listing_id"])]
    assert stored["title"] == "Senior Backend Engineer" and stored["workspace_id"] == str(ws)
    types = [n["type"] for n in stored["definition"]["nodes"]]
    assert types == ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
    names = [c["name"] for c in stored["definition"]["nodes"][0]["criteria"]]
    assert {"Python", "PostgreSQL", "FastAPI"} <= set(names)
    assert "Senior Backend Engineer" in reply_text(stream)

    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert view["listing_id"] == created["data"]["listing_id"] and view["busy"] is False
    assert [m["role"] for m in view["messages"]] == ["user", "assistant"]
    assert any(p["type"] == "data-listing" for p in view["messages"][1]["parts"])


async def test_biased_lines_are_flagged_with_their_quote(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    stream = await say(client, headers, thread["id"], JD + "\nMale candidates preferred. Age below 30 years.")
    [created] = parts(stream, "data-listing")
    assert created["data"]["flags"] == 2
    flags = listing.listings[uuid.UUID(created["data"]["listing_id"])]["policy_flags"]
    assert sorted(f["category"] for f in flags) == ["age", "gender"]
    assert "2 lines in the JD may screen on a protected trait" in reply_text(stream)


async def test_policy_check_keeps_only_quotes_in_the_jd() -> None:
    FakeChatModel.script(PolicyFindings, {"flags": [
        {"quote": "digital natives", "category": "age", "reason": "r", "suggestion": "s"},
        {"quote": "under 25", "category": "age", "reason": "invented", "suggestion": "s"},
        {"quote": "Male candidates preferred", "category": "gender", "reason": "dup of a rule", "suggestion": "s"},
    ]})
    flags = await policy_check.check("We want digital natives. Male candidates preferred.")
    assert [(f.quote, f.source) for f in flags] == [("digital natives", "rules"), ("Male candidates", "rules")]


async def test_chat_edit_is_proposed_then_applied_on_approval(client: AsyncClient, listing: FakeListing,
                                                              dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    headers = auth(ws)
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    stream = await say(client, headers, thread["id"], "Drop the take-home")
    [proposal] = parts(stream, "data-proposal")
    assert proposal["data"]["changes"] == ["Remove the take-home assignment step"]
    assert proposal["data"]["diff"][0]["kind"] == "removed"
    lid = uuid.UUID((await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()["listing_id"])
    assert listing.listings[lid]["current_version"] == 1  # nothing applied before approval

    pid = proposal["data"]["proposal_id"]
    r = await client.post(f"/v1/builder/threads/{thread['id']}/proposals/{pid}/approve", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["proposal"]["status"] == "applied" and r.json()["listing_version"] == 2
    assert "take_home" not in [n["type"] for n in listing.listings[lid]["definition"]["nodes"]]
    [event] = [e for e in dispatcher.sent if e.type == "pipeline.patch.approved"]
    assert event.data == {"listing_id": str(lid), "patch_id": pid, "base_version": 1}
    again = await client.post(f"/v1/builder/threads/{thread['id']}/proposals/{pid}/approve", headers=headers)
    assert again.json()["proposal"]["status"] == "applied" and len(listing.patches) == 1


async def test_keep_only_removes_the_other_optional_steps(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    [proposal] = parts(await say(client, headers, thread["id"], "only keep the interview node"), "data-proposal")
    assert [d["node"] for d in proposal["data"]["diff"]] == ["take_home", "online_assessment"]


async def test_approval_with_a_change_is_a_change(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    stream = await say(client, headers, thread["id"], "Looks good, but make the OA 45 minutes")
    assert parts(stream, "data-publish") == [] and len(parts(stream, "data-proposal")) == 1


async def test_approval_opens_publishing_once_no_change_is_pending(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    [part] = parts(await say(client, headers, thread["id"], "looks good to me"), "data-publish")
    assert "can_publish" in part["data"]
    await say(client, headers, thread["id"], "Drop the take-home")
    stream = await say(client, headers, thread["id"], "Looks good to me!")
    assert parts(stream, "data-publish") == [] and "isn't applied yet" in reply_text(stream)


async def test_ambiguous_and_biased_requests_change_nothing(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    stream = await say(client, headers, thread["id"], "Make it harder")
    assert parts(stream, "data-proposal") == [] and "Which step" in reply_text(stream)
    stream = await say(client, headers, thread["id"], "Only interview candidates under 30")
    assert parts(stream, "data-proposal") == [] and "protected trait" in reply_text(stream)


async def test_off_topic_requests_are_declined_not_answered(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    FakeChatModel.script(PatchProposal, {"operations": [], "on_topic": False,
                                         "reply": "To reverse a linked list, keep three pointers..."})
    stream = await say(client, headers, thread["id"], "reverse a linked list")
    assert parts(stream, "data-proposal") == []
    assert reply_text(stream).startswith("That isn't something I can help with here")
    assert "pointers" not in reply_text(stream)


async def test_invalid_operations_get_one_retry(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    FakeChatModel.script(PatchProposal,
                         {"operations": [{"op": "remove_criterion", "criterion_id": "c99"}], "reply": "first"},
                         {"operations": [{"op": "update_assessment", "time_limit_minutes": 45}], "reply": "second"})
    stream = await say(client, headers, thread["id"], "Make the OA 45 minutes")
    [proposal] = parts(stream, "data-proposal")
    assert reply_text(stream) == "second"
    assert proposal["data"]["changes"] == ["Set the online assessment time limit (minutes) to 45"]
    retry_prompt = [m for name, m in FakeChatModel.calls if name == "PatchProposal"][1][-1].content
    assert "no criterion with ID 'c99'" in retry_prompt


async def test_only_the_newest_proposal_can_be_approved(client: AsyncClient) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    first = parts(await say(client, headers, thread["id"], "Drop the take-home"), "data-proposal")[0]
    await say(client, headers, thread["id"], "Make the OA 45 minutes")
    r = await client.post(f"/v1/builder/threads/{thread['id']}/proposals/{first['data']['proposal_id']}/approve",
                          headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "proposal_closed"
    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert [p["status"] for p in view["proposals"]] == ["superseded", "pending"]


async def test_stale_proposal_fails_with_a_conflict(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    proposal = parts(await say(client, headers, thread["id"], "Drop the take-home"), "data-proposal")[0]
    lid = next(iter(listing.listings))
    listing.listings[lid]["current_version"] = 5  # changed in the form meanwhile
    r = await client.post(f"/v1/builder/threads/{thread['id']}/proposals/{proposal['data']['proposal_id']}/approve",
                          headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "version_conflict"
    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert view["proposals"][-1]["status"] == "failed"


async def test_approval_survives_the_listing_service_being_down(client: AsyncClient, listing: FakeListing,
                                                                settings: Settings) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    proposal = parts(await say(client, headers, thread["id"], "Drop the take-home"), "data-proposal")[0]
    pid = proposal["data"]["proposal_id"]
    listing.down = True
    r = await client.post(f"/v1/builder/threads/{thread['id']}/proposals/{pid}/approve", headers=headers)
    assert r.status_code == 202 and r.json()["proposal"]["status"] == "approved"
    # The listing's consumer fetches the approved patch here.
    got = await client.get(f"/internal/patches/{pid}", headers=service_token(settings))
    assert got.status_code == 200 and got.json()["operations"] == [{"op": "remove_node", "node": "take_home"}]
    stranger = service_token(settings, new_keypair("x"), "admin")
    assert (await client.get(f"/internal/patches/{pid}", headers=stranger)).status_code == 403


async def test_threads_are_per_workspace_and_one_turn_at_a_time(client: AsyncClient, db: Database) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    assert (await client.get(f"/v1/builder/threads/{thread['id']}", headers=auth())).status_code == 404
    assert (await client.post("/v1/builder/threads", json={}, headers=auth(role="candidate"))).status_code == 403
    async with db.transaction() as tx:
        await tx.execute("update threads set busy_until = now() + interval '1 minute' where id = :id",
                         {"id": thread["id"]})
    r = await client.post(f"/v1/builder/threads/{thread['id']}/messages", json={"text": "hi"}, headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "turn_in_progress"


async def test_thread_for_an_existing_listing(client: AsyncClient, listing: FakeListing) -> None:
    ws = uuid.uuid4()
    headers = auth(ws)
    first = await new_thread(client, headers)
    await say(client, headers, first["id"], JD)
    lid = (await client.get(f"/v1/builder/threads/{first['id']}", headers=headers)).json()["listing_id"]
    same = await new_thread(client, headers, listing_id=lid)
    assert same["id"] == first["id"]
    r = await client.post("/v1/builder/threads", json={"listing_id": lid}, headers=auth())
    assert r.status_code == 404


async def test_published_listing_marks_its_thread(client: AsyncClient, db: Database) -> None:
    from app.events.consumers import mark_listing_published

    ws = uuid.uuid4()
    headers = auth(ws)
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    lid = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()["listing_id"]
    event = Envelope.new(type="listing.published", source="listing", subject=lid, workspace_id=ws,
                         data={"listing_id": lid, "version": 1})
    assert await handle(db, mark_listing_published, event) is True
    assert (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()["listing_status"] == \
        "published"


async def test_each_turn_reports_its_model_usage(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    ws = uuid.uuid4()
    headers = auth(ws)
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    [usage] = [e for e in dispatcher.sent if e.type == "ai.usage.recorded"]
    assert usage.workspace_id == ws and usage.data["service"] == "builder"
    tasks = {i["task"] for i in usage.data["items"]}
    assert {"classify_input", "draft_listing", "jd_policy_check"} <= tasks
    assert all(i["calls"] >= 1 and i["input_tokens"] > 0 for i in usage.data["items"])


async def test_budget_reached_refuses_the_turn_and_keeps_the_thread(settings: Settings, db: Database,
                                                                    bus, listing: FakeListing) -> None:
    from httpx import ASGITransport

    from hirevine_ai.budget import BudgetStatus

    from app.main import build_app

    class Spent:
        async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
            return BudgetStatus(False, "workspace", "2026-12-18T00:00:00+05:30")

    app = build_app(settings, db, bus, listing, budget=Spent())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        headers = auth()
        thread = await new_thread(c, headers)
        r = await c.post(f"/v1/builder/threads/{thread['id']}/messages", json={"text": JD}, headers=headers)
        assert r.status_code == 429 and r.json()["code"] == "ai_budget_reached"
        assert r.json()["scope"] == "workspace"
        view = (await c.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
        assert view["messages"] == [] and view["busy"] is False
    assert listing.calls == []


async def test_turns_are_rate_limited_per_manager(client: AsyncClient, settings: Settings) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    codes = []
    for _ in range(settings.turns_per_minute + 1):
        r = await client.post(f"/v1/builder/threads/{thread['id']}/messages", json={"text": "hi"}, headers=headers)
        codes.append(r.status_code)
    assert codes[-1] == 429 and 429 not in codes[:-1]


async def test_an_applied_change_can_be_undone_once(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    [proposal] = parts(await say(client, headers, thread["id"], "Drop the take-home"), "data-proposal")
    base = f"/v1/builder/threads/{thread['id']}/proposals/{proposal['data']['proposal_id']}"
    r = await client.post(f"{base}/undo", headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "proposal_closed"
    await client.post(f"{base}/approve", headers=headers)
    r = await client.post(f"{base}/undo", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["proposal"]["status"] == "undone" and r.json()["listing_version"] == 3
    [stored] = listing.listings.values()
    assert "take_home" in [n["type"] for n in stored["definition"]["nodes"]]
    again = await client.post(f"{base}/undo", headers=headers)
    assert again.status_code == 200 and stored["current_version"] == 3


async def test_undo_is_refused_after_a_later_change(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    await say(client, headers, thread["id"], JD)
    [proposal] = parts(await say(client, headers, thread["id"], "Drop the take-home"), "data-proposal")
    base = f"/v1/builder/threads/{thread['id']}/proposals/{proposal['data']['proposal_id']}"
    await client.post(f"{base}/approve", headers=headers)
    next(iter(listing.listings.values()))["current_version"] = 7
    r = await client.post(f"{base}/undo", headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "version_conflict"


async def test_trying_again_doesnt_repeat_the_message(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    thread = await new_thread(client, headers)
    listing.down = True
    stream = await say(client, headers, thread["id"], JD)
    assert parts(stream, "error")
    listing.down = False
    stream = await say(client, headers, thread["id"], JD)
    assert parts(stream, "data-listing")
    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert [m["role"] for m in view["messages"]] == ["user", "assistant"]


async def test_a_stopped_turn_writes_nothing_and_frees_the_thread(client: AsyncClient, listing: FakeListing,
                                                                  monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api import routes

    headers = auth()
    thread = await new_thread(client, headers)
    label = routes.node_label
    stopped = asyncio.Event()

    async def stop() -> None:
        r = await client.post(f"/v1/builder/threads/{thread['id']}/stop", headers=headers)
        assert r.status_code == 204, r.text
        stopped.set()

    async def held(self: Any) -> bool:  # the manager presses Stop while the first step runs
        if not stopped.is_set():
            await stop()
        return await still_mine(self)

    still_mine = routes.Turn._still_mine
    monkeypatch.setattr(routes.Turn, "_still_mine", held)
    stream = await say(client, headers, thread["id"], JD)
    assert {c["data"]["label"] for c in parts(stream, "data-step")} == {label("classify_input")}
    assert parts(stream, "error") == [] and listing.calls == []
    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert [m["role"] for m in view["messages"]] == ["user"] and view["busy"] is False
    monkeypatch.undo()
    assert parts(await say(client, headers, thread["id"], JD), "data-listing")
    other = await client.post(f"/v1/builder/threads/{thread['id']}/stop", headers=auth())
    assert other.status_code == 404


async def test_a_word_file_becomes_the_job_description(client: AsyncClient, listing: FakeListing) -> None:
    headers = auth()
    doc = docx.Document()
    for line in JD.splitlines():
        doc.add_paragraph(line)
    buffer = io.BytesIO()
    doc.save(buffer)
    r = await client.post("/v1/builder/documents", content=buffer.getvalue(), headers=headers)
    assert r.status_code == 200, r.text
    text = r.json()["text"]
    assert text.startswith("Senior Backend Engineer") and r.json()["words"] == len(text.split())

    thread = await new_thread(client, headers)
    r = await client.post(f"/v1/builder/threads/{thread['id']}/messages", headers=headers, json={
        "text": "We're a fintech in Pune.", "attachment": {"name": "jd.docx", "text": text}})
    [created] = parts(chunks(r.text), "data-listing")
    # The note helps the draft; only the file is what candidates read.
    assert listing.listings[uuid.UUID(created["data"]["listing_id"])]["description"] == text
    view = (await client.get(f"/v1/builder/threads/{thread['id']}", headers=headers)).json()
    assert [p["type"] for p in view["messages"][0]["parts"]] == ["data-attachment", "text"]


async def test_files_that_arent_a_job_description_are_refused(client: AsyncClient) -> None:
    headers = auth()
    for content, code in ((b"\x00\x01binary", "unreadable_file"), (b"too short", "no_text"),
                          (b"word " * 5000, "too_long")):
        r = await client.post("/v1/builder/documents", content=content, headers=headers)
        assert r.status_code == 422 and r.json()["code"] == code
    r = await client.post("/v1/builder/documents", content=b"x" * (4 * 1024 * 1024 + 1), headers=headers)
    assert r.status_code == 413
    r = await client.post("/v1/builder/documents", content=b"x", headers=auth(role="candidate"))
    assert r.status_code == 403
