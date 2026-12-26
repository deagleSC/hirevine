"""Organisations: hiring accounts open only from an invite, admins manage their people, and members can't."""

from __future__ import annotations

import asyncio
import json
import uuid

from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events.dispatcher import RecordingDispatcher

from app.config import Settings
from tests.conftest import ADMIN_SVC, make_client
from tests.test_identity import PASSWORD, email, invite, service_auth, sign_up


def bearer(session: dict) -> dict[str, str]:
    return {"authorization": f"Bearer {session['access_token']}"}


async def accept(client: AsyncClient, addr: str, code: str | None, name: str = "Ravi", password: str = PASSWORD):
    return await client.post("/v1/identity/sign-up", json={"email": addr, "password": password, "display_name": name,
                                                           "role": "manager", "invite_code": code})


async def invite_colleague(client: AsyncClient, admin: dict, role: str = "member", addr: str | None = None) -> dict:
    r = await client.post("/v1/identity/team/invites", headers=bearer(admin), json={"email": addr or email(),
                                                                                   "role": role})
    assert r.status_code == 201, r.text
    assert r.headers["cache-control"] == "no-store"
    return r.json()


async def colleague(client: AsyncClient, admin: dict, role: str = "member") -> dict:
    made = await invite_colleague(client, admin, role)
    r = await accept(client, made["invite"]["email"], made["code"])
    assert r.status_code == 201, r.text
    return r.json()


async def sign_in(client: AsyncClient, addr: str, password: str = PASSWORD):
    return await client.post("/v1/identity/sign-in", json={"email": addr, "password": password})


async def test_a_hiring_account_opens_only_from_a_live_invite(client: AsyncClient, db: Database) -> None:
    addr = email()
    r = await accept(client, addr, None)
    assert r.status_code == 403 and r.json()["code"] == "invite_required"
    assert (await accept(client, addr, "made-up")).json()["code"] == "invite_not_found"

    made = await invite(client, addr, "Northwind", listings=5)
    async with db.transaction() as tx:  # the code itself is never stored
        assert made["code"] not in str(await tx.fetch_all("select * from invites"))
    offer = (await client.post("/v1/identity/invites/check", json={"code": made["code"]})).json()
    assert (offer["email"], offer["organisation"], offer["role"], offer["new_organisation"], offer["listings"]) == (
        addr, "Northwind", "admin", True, 5)
    r = await accept(client, email(), made["code"])
    assert r.status_code == 403 and r.json()["code"] == "invite_other_email"
    assert (await accept(client, addr, made["code"], password="short")).json()["code"] == "weak_password"

    results = await asyncio.gather(*(accept(client, addr, made["code"]) for _ in range(4)))
    assert sorted(r.status_code for r in results) == [201, 409, 409, 409]
    r = await client.post("/v1/identity/invites/check", json={"code": made["code"]})
    assert r.status_code == 409 and r.json()["code"] == "invite_used"


async def test_cancelled_replaced_and_expired_invites_say_so(client: AsyncClient, settings: Settings,
                                                             db: Database) -> None:
    svc = service_auth(settings, "admin", ADMIN_SVC)

    async def why(code: str) -> str:
        return (await client.post("/v1/identity/invites/check", json={"code": code})).json()["code"]

    made = await invite(client, email())
    r = await client.post(f"/internal/admin/invites/{made['invite']['id']}/cancel", headers=svc)
    assert r.json()["status"] == "cancelled" and await why(made["code"]) == "invite_cancelled"
    r = await client.post(f"/internal/admin/invites/{made['invite']['id']}/cancel", headers=svc)
    assert r.status_code == 409

    old = await invite(client, email())
    async with db.transaction() as tx:
        await tx.execute("update invites set expires_at = now() where id = :i", {"i": uuid.UUID(old["invite"]["id"])})
    assert await why(old["code"]) == "invite_expired"

    admin = await sign_up(client)
    first = await invite_colleague(client, admin)
    second = await invite_colleague(client, admin, addr=first["invite"]["email"])
    assert await why(first["code"]) == "invite_cancelled"
    team = (await client.get("/v1/identity/team", headers=bearer(admin))).json()
    assert [i["id"] for i in team["invites"]] == [second["invite"]["id"]]
    # Hirevine's list has only the invites that start an organisation.
    listed, cursor = [], ""
    while cursor is not None:
        page = (await client.get("/internal/admin/invites", params={"limit": 2, "cursor": cursor}, headers=svc)).json()
        listed += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
    assert len(listed) == len(set(listed))
    assert made["invite"]["id"] in listed and second["invite"]["id"] not in listed


async def test_an_address_belongs_to_one_account(client: AsyncClient, settings: Settings) -> None:
    admin = await sign_up(client)
    candidate, elsewhere = email(), email()
    await sign_up(client, "candidate", candidate)
    await sign_up(client, "manager", elsewhere)
    answers = [await client.post("/v1/identity/team/invites", headers=bearer(admin), json={"email": e})
               for e in (candidate, elsewhere, admin["user"]["email"])]
    assert [r.status_code for r in answers] == [409, 409, 409]
    # The same words each time: the answer doesn't tell an organisation who has a candidate account.
    assert len({(r.json()["title"], r.json()["detail"]) for r in answers}) == 1
    # And someone who became a candidate after being invited can't use the invite.
    made = await invite_colleague(client, admin)
    await sign_up(client, "candidate", made["invite"]["email"])
    assert (await accept(client, made["invite"]["email"], made["code"])).status_code == 409


async def test_a_member_is_refused_every_team_and_settings_action(client: AsyncClient) -> None:
    admin = await sign_up(client)
    member = await colleague(client, admin)
    waiting = await invite_colleague(client, admin)
    assert member["user"]["workspace"] == {"id": admin["user"]["workspace"]["id"], "name": "Acme", "role": "member"}
    them = admin["user"]["id"]
    calls = [("GET", "/team", None), ("POST", "/team/invites", {"email": email(), "role": "admin"}),
             ("POST", f"/team/invites/{waiting['invite']['id']}/cancel", None),
             ("PATCH", f"/team/members/{member['user']['id']}", {"role": "admin"}),
             ("DELETE", f"/team/members/{them}", None), ("POST", f"/team/members/{them}/password-reset", None),
             ("PATCH", "/workspace", {"name": "Mine now"})]
    for method, path, body in calls:
        r = await client.request(method, f"/v1/identity{path}", headers=bearer(member), json=body)
        assert r.status_code == 403 and r.json()["code"] == "admins_only", (method, path)
    candidate = await sign_up(client, "candidate")
    for method, path, body in calls:
        r = await client.request(method, f"/v1/identity{path}", headers=bearer(candidate), json=body)
        assert r.status_code == 403, (method, path)


async def test_an_admin_reaches_only_their_own_organisation(client: AsyncClient) -> None:
    ours, theirs = await sign_up(client), await sign_up(client)
    person = (await colleague(client, theirs))["user"]["id"]
    waiting = (await invite_colleague(client, theirs))["invite"]["id"]
    for method, path, body in (("PATCH", f"/members/{person}", {"role": "admin"}),
                               ("DELETE", f"/members/{person}", None),
                               ("POST", f"/members/{person}/password-reset", None),
                               ("POST", f"/invites/{waiting}/cancel", None)):
        r = await client.request(method, f"/v1/identity/team{path}", headers=bearer(ours), json=body)
        assert r.status_code == 404, (method, path)
    team = (await client.get("/v1/identity/team", headers=bearer(ours))).json()
    assert [m["id"] for m in team["members"]] == [ours["user"]["id"]] and team["invites"] == []


async def test_a_new_role_counts_at_once(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    admin = await sign_up(client)
    member = await colleague(client, admin)
    path = f"/v1/identity/team/members/{member['user']['id']}"
    assert (await client.patch(path, headers=bearer(admin), json={"role": "admin"})).status_code == 204
    # The access token they already had works for it, and stops working for it, straight away.
    assert (await client.get("/v1/identity/team", headers=bearer(member))).status_code == 200
    assert (await client.patch(path, headers=bearer(admin), json={"role": "member"})).status_code == 204
    assert (await client.get("/v1/identity/team", headers=bearer(member))).status_code == 403
    changes = [(e.data["action"], e.data["role"]) for e in dispatcher.sent if e.type == "organisation.changed"]
    assert changes == [("joined", "admin"), ("invited", "member"), ("joined", "member"), ("role_changed", "admin"),
                       ("role_changed", "member")]


async def test_a_removed_person_is_signed_out_and_can_come_back(client: AsyncClient) -> None:
    admin = await sign_up(client)
    member = await colleague(client, admin)  # the client's cookie is now the member's
    addr = member["user"]["email"]
    link = await client.post(f"/v1/identity/team/members/{member['user']['id']}/password-reset", headers=bearer(admin))
    r = await client.delete(f"/v1/identity/team/members/{member['user']['id']}", headers=bearer(admin))
    assert r.status_code == 204
    assert (await client.post("/v1/identity/refresh")).status_code == 401
    r = await sign_in(client, addr)
    assert r.status_code == 403 and r.json()["code"] == "no_organisation"
    r = await client.post("/v1/identity/password-reset", json={"token": link.json()["token"], "password": PASSWORD})
    assert r.status_code == 410
    assert (await client.get("/v1/identity/me", headers=bearer(member))).json()["workspace"] is None

    # Another organisation takes them on: the same account, with the password they choose now.
    other = await sign_up(client)
    made = await invite_colleague(client, other, addr=addr)
    r = await accept(client, addr, made["code"], "Ravi K", "a different battery")
    assert r.status_code == 201 and r.json()["user"]["id"] == member["user"]["id"]
    assert r.json()["user"]["workspace"]["id"] == other["user"]["workspace"]["id"]
    assert (await sign_in(client, addr)).status_code == 401
    assert (await sign_in(client, addr, "a different battery")).status_code == 200


async def test_an_organisation_keeps_an_admin(client: AsyncClient, settings: Settings, db: Database) -> None:
    admin = await sign_up(client)
    second = await colleague(client, admin, "admin")
    me, them = admin["user"]["id"], second["user"]["id"]
    r = await client.delete(f"/v1/identity/team/members/{me}", headers=bearer(admin))
    assert r.status_code == 409 and r.json()["code"] == "own_account"
    # Both step down at the same moment: one of them has to stay.
    async with make_client(settings, db, RecordingDispatcher()) as other:
        results = await asyncio.gather(
            client.patch(f"/v1/identity/team/members/{me}", headers=bearer(admin), json={"role": "member"}),
            other.patch(f"/v1/identity/team/members/{them}", headers=bearer(second), json={"role": "member"}))
    assert sorted(r.status_code for r in results) == [204, 409]
    left = next(s for s, r in zip((admin, second), results, strict=True) if r.status_code == 409)
    team = (await client.get("/v1/identity/team", headers=bearer(left))).json()
    assert [m["id"] for m in team["members"] if m["role"] == "admin"] == [left["user"]["id"]]

    # A suspended admin doesn't count as one.
    other_id = them if left is admin else me
    await client.patch(f"/v1/identity/team/members/{other_id}", headers=bearer(left), json={"role": "admin"})
    await client.post(f"/internal/admin/users/{other_id}/status", headers=service_auth(settings, "admin", ADMIN_SVC),
                      json={"status": "disabled"})
    r = await client.patch(f"/v1/identity/team/members/{left['user']['id']}", headers=bearer(left),
                           json={"role": "member"})
    assert r.status_code == 409 and r.json()["code"] == "last_admin"


async def test_a_password_link_works_and_events_carry_no_secrets(client: AsyncClient,
                                                                 dispatcher: RecordingDispatcher) -> None:
    admin = await sign_up(client)
    member = await colleague(client, admin)
    headers = bearer(admin) | {"idempotency-key": uuid.uuid4().hex}
    path = f"/v1/identity/team/members/{member['user']['id']}/password-reset"
    r = await client.post(path, headers=headers)
    assert r.status_code == 201 and r.json()["email"] == member["user"]["email"]
    assert r.headers["cache-control"] == "no-store"
    # Not stored for replay: the same key makes a new link.
    assert (await client.post(path, headers=headers)).json()["token"] != r.json()["token"]
    token = (await client.post(path, headers=headers)).json()["token"]
    r = await client.post("/v1/identity/password-reset", json={"token": token, "password": "a different battery"})
    assert r.status_code == 204
    assert (await sign_in(client, member["user"]["email"], "a different battery")).status_code == 200
    sent = json.dumps([e.data for e in dispatcher.sent], default=str)
    assert token not in sent and "@" not in sent
    assert "password_link" in sent


async def test_an_admin_renames_the_organisation(client: AsyncClient) -> None:
    admin = await sign_up(client)
    r = await client.patch("/v1/identity/workspace", headers=bearer(admin), json={"name": "  "})
    assert r.status_code == 422
    r = await client.patch("/v1/identity/workspace", headers=bearer(admin), json={"name": " Acme India "})
    assert r.json()["name"] == "Acme India"
