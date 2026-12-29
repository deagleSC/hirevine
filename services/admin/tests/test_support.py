"""Contact support: requests from signed-in people and from the public site, the admin inbox, and who can see what."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events import Envelope
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher

from app.api import support as api
from app.events.consumers import user_deleted
from app.repo import support
from tests.conftest import FakeDownstream, auth
from tests.test_admin import user_row

ADMIN = uuid.uuid4()


@pytest.fixture(autouse=True)
def people(down: FakeDownstream) -> None:
    down.on("identity", "GET", f"/internal/admin/users/{ADMIN}", user_row(ADMIN, email="ops@hirevine.in", role="admin"))
    down.on("identity", "GET", "/internal/admin/users/", lambda p, j: user_row(uuid.UUID(p.rsplit("/", 1)[1])))
    down.on("identity", "GET", "/internal/admin/users?", {"items": [], "next_cursor": None})


async def ask(client: AsyncClient, user: uuid.UUID, role: str = "candidate", **body: Any) -> dict[str, Any]:
    r = await client.post("/v1/support/requests", headers=auth(role, user),
                          json={"topic": "application", "message": "My take-home link is refused"} | body)
    assert r.status_code == 201, r.text
    return r.json()


async def act(client: AsyncClient, request_id: str, action: str, body: dict[str, Any]) -> dict[str, Any]:
    r = await client.post(f"/v1/admin/support/requests/{request_id}/{action}", headers=auth(user_id=ADMIN), json=body)
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_request_is_answered_and_opens_again_when_the_person_writes(
        client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    user = uuid.uuid4()
    asked = await ask(client, user)
    assert asked["reference"].startswith("HV-") and asked["status"] == "open"

    seen = await act(client, asked["id"], "reply", {"message": "Make the repository public, then try again."})
    assert seen["request"]["status"] == "answered" and seen["request"]["email"] == "asha@example.com"
    assert seen["account"]["id"] == str(user)
    assert seen["messages"][-1]["author_email"] == "ops@hirevine.in"
    event = next(e for e in dispatcher.sent if e.type == "support.replied")
    assert event.data == {"request_id": asked["id"], "user_id": str(user)}  # IDs only, never the words

    mine = (await client.get(f"/v1/support/requests/{asked['id']}", headers=auth("candidate", user))).json()
    assert [m["sender"] for m in mine["messages"]] == ["you", "support"] and mine["status"] == "answered"
    assert "ops@hirevine.in" not in str(mine)

    r = await client.post(f"/v1/support/requests/{asked['id']}/messages", headers=auth("candidate", user),
                          json={"message": "That worked, thank you"})
    assert r.json()["status"] == "open" and len(r.json()["messages"]) == 3
    told = [e.data for e in dispatcher.sent if e.type == "support.received"]
    assert told == [{"request_id": asked["id"]}] * 2  # when it was sent, and when they wrote again
    assert (await act(client, asked["id"], "reply", {"message": "Glad to hear it.", "resolve": True})
            )["request"]["status"] == "resolved"


async def test_a_persons_requests_page_by_latest_activity(client: AsyncClient) -> None:
    user = uuid.uuid4()
    ids = [(await ask(client, user))["id"] for _ in range(3)]
    await client.post(f"/v1/support/requests/{ids[0]}/messages", headers=auth("candidate", user),
                      json={"message": "Hi"})
    seen, cursor = [], ""
    while cursor is not None:
        page = (await client.get("/v1/support/requests", params={"limit": 2, "cursor": cursor},
                                 headers=auth("candidate", user))).json()
        seen += [r["id"] for r in page["items"]]
        cursor = page["next_cursor"]
    assert seen == [ids[0], ids[2], ids[1]]


async def test_notes_and_other_peoples_requests_stay_hidden(client: AsyncClient, db: Database,
                                                            dispatcher: RecordingDispatcher) -> None:
    user, other = uuid.uuid4(), uuid.uuid4()
    asked = await ask(client, user, "manager", topic="listings", message="Can we have two more listings?")
    noted = await act(client, asked["id"], "notes", {"message": "Pilot customer, grant them"})
    assert noted["request"]["status"] == "open" and noted["messages"][-1]["kind"] == "note"
    assert not [e for e in dispatcher.sent if e.type == "support.replied"]

    mine = await client.get(f"/v1/support/requests/{asked['id']}", headers=auth("manager", user))
    assert len(mine.json()["messages"]) == 1 and "Pilot customer" not in mine.text
    # The database hides the note too, whatever the query asks for.
    async with db.transaction({"sub": str(user), "role": "manager"}) as tx:
        assert [m["kind"] for m in await support.messages(tx, uuid.UUID(asked["id"]))] == ["message"]

    path = f"/v1/support/requests/{asked['id']}"
    assert (await client.get(path, headers=auth("manager", other))).status_code == 404
    r = await client.post(f"{path}/messages", headers=auth("manager", other), json={"message": "Hello"})
    assert r.status_code == 404
    assert (await client.get("/v1/support/requests", headers=auth("manager", other))).json()["items"] == []
    assert (await client.get("/v1/support/requests", headers=auth("admin"))).status_code == 403
    assert (await client.get("/v1/support/requests")).status_code == 401
    for role in ("manager", "candidate"):
        for p in ("summary", "requests", f"requests/{asked['id']}"):
            assert (await client.get(f"/v1/admin/support/{p}", headers=auth(role, user))).status_code == 403


async def test_a_visitor_writes_without_an_account(client: AsyncClient, down: FakeDownstream,
                                                   dispatcher: RecordingDispatcher) -> None:
    account = uuid.uuid4()
    down.on("identity", "GET", "/internal/admin/users?q=ravi", {"next_cursor": None, "items": [
        user_row(uuid.uuid4(), email="x.ravi@example.com"), user_row(account, email="Ravi@example.com")]})
    body = {"name": "Ravi", "email": "ravi@example.com", "topic": "account", "message": "I forgot my password"}
    r = await client.post("/v1/support/contact", json=body, headers={"x-forwarded-for": "10.0.0.1"})
    assert r.status_code == 201
    reference = r.json()["reference"]
    page = (await client.get("/v1/admin/support/requests", params={"q": reference}, headers=auth())).json()
    row = page["items"][0]
    assert (row["source"], row["email"], row["user_id"]) == ("public", "ravi@example.com", None)

    detail = await act(client, row["id"], "reply", {"message": "Emailed: here is how we can help"})
    assert detail["account"]["id"] == str(account)  # the exact address, not one that contains it
    assert detail["request"]["status"] == "answered"
    assert not [e for e in dispatcher.sent if e.type == "support.replied"]  # nobody to notify in the app

    for bad in ({"email": "not an address"}, {"message": "  "}, {"message": "x" * 4001}, {"topic": "spam"},
                {"message": "a\x00b"}):
        assert (await client.post("/v1/support/contact", json=body | bad)).status_code == 422


async def test_the_public_form_is_limited_per_address_and_per_network(client: AsyncClient) -> None:
    async def send(ip: str, email: str) -> int:
        r = await client.post("/v1/support/contact", headers={"x-forwarded-for": ip},
                              json={"name": "A", "email": email, "topic": "other", "message": "Hello"})
        return r.status_code

    one_network = [await send("10.1.0.1", f"a{i}@example.com") for i in range(api.PUBLIC_PER_IP.count + 1)]
    assert one_network == [201] * api.PUBLIC_PER_IP.count + [429]
    one_address = [await send(f"10.2.0.{i}", "same@example.com") for i in range(api.PUBLIC_PER_EMAIL.count + 1)]
    assert one_address == [201] * api.PUBLIC_PER_EMAIL.count + [429]


async def test_the_inbox_puts_the_longest_wait_first_and_pages(client: AsyncClient, db: Database) -> None:
    async with db.transaction() as tx:
        await tx.execute("delete from support_requests")
    user = uuid.uuid4()
    first, second, third = [await ask(client, user, message=f"Question {i}") for i in range(3)]
    await client.post(f"/v1/support/requests/{first['id']}/messages", headers=auth("candidate", user),
                      json={"message": "Any news?"})  # writing again doesn't lose the place in the queue
    await act(client, second["id"], "reply", {"message": "Answered"})
    assert (await client.get("/v1/admin/support/summary", headers=auth())).json() == {"open": 2}

    async def page(**params: Any) -> dict[str, Any]:
        return (await client.get("/v1/admin/support/requests", params=params, headers=auth())).json()

    top = await page(status="open", limit=1)
    rest = await page(status="open", limit=1, cursor=top["next_cursor"])
    assert [top["items"][0]["id"], rest["items"][0]["id"]] == [first["id"], third["id"]]
    assert rest["next_cursor"] is None
    assert [i["id"] for i in (await page())["items"]] == [second["id"], first["id"], third["id"]]
    assert (await page(source="public"))["items"] == []


async def test_admin_actions_are_audited_without_the_words(client: AsyncClient) -> None:
    asked = await ask(client, uuid.uuid4())
    await act(client, asked["id"], "reply", {"message": "A private answer"})
    await act(client, asked["id"], "status", {"status": "resolved"})
    await act(client, asked["id"], "status", {"status": "open"})
    log = await client.get(f"/v1/admin/audit?target_id={asked['id']}", headers=auth())
    assert [e["action"] for e in log.json()["items"]] == ["support.reopened", "support.resolved", "support.replied"]
    assert log.json()["items"][0]["detail"]["reference"] == asked["reference"]
    assert "private" not in log.text


async def test_a_request_is_kept_when_identity_is_down(client: AsyncClient, down: FakeDownstream) -> None:
    down.answers.clear()
    assert (await ask(client, uuid.uuid4()))["status"] == "open"


async def test_deleting_an_account_erases_its_requests(client: AsyncClient, db: Database) -> None:
    user, other = uuid.uuid4(), uuid.uuid4()
    gone, kept = await ask(client, user), await ask(client, other)
    await handle(db, user_deleted, Envelope.new(type="user.deleted", source="identity", subject=user,
                                                workspace_id=None, data={"user_id": user}))
    async with db.transaction() as tx:
        assert await support.get(tx, uuid.UUID(gone["id"])) is None
        assert await support.messages(tx, uuid.UUID(gone["id"])) == []
        assert await support.get(tx, uuid.UUID(kept["id"])) is not None
