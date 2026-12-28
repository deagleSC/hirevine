from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient

from hirevine_core.auth import AccessTokenVerifier, JwksCache
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import rls_gaps

from app.config import Settings
from tests.conftest import URLS, make_client

PASSWORD = "correct horse battery"


def email() -> str:
    return f"user-{uuid.uuid4().hex[:10]}@example.com"


async def sign_up(client: AsyncClient, role: str = "manager", addr: str | None = None,
                  organisation: str = "Acme") -> dict:
    addr = addr or email()
    body = {"email": addr, "password": PASSWORD, "display_name": "Asha Rao", "role": role}
    if role == "manager":
        body["invite_code"] = (await invite(client, addr, organisation))["code"]
    r = await client.post("/v1/identity/sign-up", json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def hirevine_admin() -> uuid.UUID:
    from app import cli

    addr = email()
    await cli.create_admin(addr, "Ops", PASSWORD)
    async with Database(URLS["identity"]).transaction() as tx:
        row = await tx.fetch_one("select id from users where email = :e", {"e": addr})
    assert row
    return row["id"]


async def invite(client: AsyncClient, addr: str, organisation: str = "Acme", listings: int = 2) -> dict:
    """Hirevine's invite to a new organisation's first admin."""
    from tests.conftest import ADMIN_SVC

    r = await client.post("/internal/admin/invites", headers=service_auth(Settings(), "admin", ADMIN_SVC), json={
        "organisation": organisation, "email": addr, "listings": listings, "expires_in_days": 14,
        "actor_id": str(await hirevine_admin())})
    assert r.status_code == 201, r.text
    return r.json()


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "identity") == []


async def test_manager_sign_up_creates_a_workspace_and_announces_it(
    client: AsyncClient, dispatcher: RecordingDispatcher, settings: Settings
) -> None:
    made = await invite(client, "founder@example.com", listings=5)
    r = await client.post("/v1/identity/sign-up", json={"email": "Founder@Example.com", "password": PASSWORD,
                                                        "display_name": "Asha", "role": "manager",
                                                        "invite_code": made["code"]})
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["role"] == "manager" and body["user"]["email"] == "founder@example.com"
    assert (body["user"]["workspace"]["name"], body["user"]["workspace"]["role"]) == ("Acme", "admin")
    cookie = r.headers["set-cookie"]
    assert "hv_refresh=" in cookie and "HttpOnly" in cookie and "Path=/v1/identity" in cookie
    assert "samesite=lax" in cookie.lower()
    assert r.headers["cache-control"] == "no-store"

    jwks = (await client.get("/v1/identity/jwks.json")).json()
    p = await AccessTokenVerifier(settings, JwksCache(inline=json.dumps(jwks))).verify(body["access_token"])
    assert p.role == "manager" and str(p.workspace_id) == body["user"]["workspace"]["id"]

    created, joined = dispatcher.sent
    assert created.type == "workspace.created" and created.source == "identity"
    assert created.data["workspace_id"] == body["user"]["workspace"]["id"]
    assert created.data["owner_id"] == body["user"]["id"]
    assert created.data["listings"] == 5 and created.data["granted_by"]
    assert (joined.type, joined.data["action"]) == ("organisation.changed", "joined")


async def test_candidate_sign_up_has_no_workspace(client: AsyncClient, dispatcher: RecordingDispatcher) -> None:
    body = await sign_up(client, "candidate")
    assert body["user"]["role"] == "candidate" and body["user"]["workspace"] is None
    assert dispatcher.sent == []


async def test_admin_cannot_sign_up_through_the_api(client: AsyncClient) -> None:
    r = await client.post("/v1/identity/sign-up", json={"email": email(), "password": PASSWORD,
                                                        "display_name": "X", "role": "admin"})
    assert r.status_code == 422


async def test_duplicate_email_and_weak_password(client: AsyncClient) -> None:
    addr = email()
    await sign_up(client, "candidate", addr)
    r = await client.post("/v1/identity/sign-up", json={"email": addr.upper(), "password": PASSWORD,
                                                        "display_name": "X", "role": "candidate"})
    assert r.status_code == 409 and r.json()["code"] == "email_taken"
    r = await client.post("/v1/identity/sign-up", json={"email": email(), "password": "short",
                                                        "display_name": "X", "role": "candidate"})
    assert r.status_code == 422 and r.json()["code"] == "weak_password"


async def test_sign_in_and_me(client: AsyncClient) -> None:
    addr = email()
    await sign_up(client, "candidate", addr)
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})
    assert r.status_code == 200
    token = r.json()["access_token"]
    me = await client.get("/v1/identity/me", headers={"authorization": f"Bearer {token}"})
    assert me.json()["email"] == addr and me.json()["role"] == "candidate"
    bad = await client.post("/v1/identity/sign-in", json={"email": addr, "password": "wrong password!"})
    assert bad.status_code == 401 and bad.json()["code"] == "invalid_credentials"
    unknown = await client.post("/v1/identity/sign-in", json={"email": email(), "password": PASSWORD})
    assert unknown.status_code == 401 and unknown.json()["code"] == "invalid_credentials"


async def test_lockout_after_repeated_failures(client: AsyncClient) -> None:
    addr = email()
    await sign_up(client, "candidate", addr)
    for _ in range(5):
        r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": "wrong password!"})
        assert r.status_code == 401
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})
    assert r.status_code == 423 and r.json()["code"] == "account_locked"


async def test_sign_in_is_rate_limited_per_ip(settings: Settings, db: Database, dispatcher: RecordingDispatcher):
    limited = settings.model_copy(update={"sign_in_attempts_per_ip": 3})
    async with make_client(limited, db, dispatcher) as c:
        ip = {"x-forwarded-for": f"203.0.113.{uuid.uuid4().int % 250}"}
        codes = [(await c.post("/v1/identity/sign-in", headers=ip,
                               json={"email": email(), "password": PASSWORD})).status_code for _ in range(4)]
    assert codes == [401, 401, 401, 429]


async def _refresh_with(client: AsyncClient, cookie: str | None):  # type: ignore[no-untyped-def]
    client.cookies.clear()  # or the jar sends the cookie the server set as well
    client.cookies.set("hv_refresh", cookie or "", path="/v1/identity")
    return await client.post("/v1/identity/refresh")


async def test_refresh_rotates_and_reuse_ends_the_session(client: AsyncClient) -> None:
    await sign_up(client, "manager")
    first = client.cookies.get("hv_refresh")
    r = await client.post("/v1/identity/refresh")
    assert r.status_code == 200 and r.json()["user"]["role"] == "manager"
    second = client.cookies.get("hv_refresh")
    assert second and second != first
    r = await _refresh_with(client, second)
    assert r.status_code == 200
    third = r.cookies.get("hv_refresh")
    # Replay the first cookie after its replacement was used: refused, and the whole session is revoked.
    r = await _refresh_with(client, first)
    assert r.status_code == 401 and r.json()["code"] == "session_ended"
    assert (await _refresh_with(client, third)).status_code == 401


async def test_a_reload_that_lost_the_new_cookie_keeps_the_session(client: AsyncClient, db: Database) -> None:
    me = (await sign_up(client, "manager"))["user"]["id"]
    first = client.cookies.get("hv_refresh")
    assert (await client.post("/v1/identity/refresh")).status_code == 200  # the reload never sees this answer
    assert (await _refresh_with(client, first)).status_code == 200
    # Reloading again is fine too, and only the newest cookie is live.
    assert (await _refresh_with(client, first)).status_code == 200
    live = "select count(*) as n from refresh_tokens where user_id = :u and revoked_at is null"
    async with db.transaction() as tx:
        row = await tx.fetch_one(live, {"u": uuid.UUID(me)})
        assert row and row["n"] == 1
        # Later on, the old cookie is a replay again.
        await tx.execute("update refresh_tokens set revoked_at = revoked_at - interval '1 minute' "
                         "where user_id = :u and revoked_at is not null", {"u": uuid.UUID(me)})
    assert (await _refresh_with(client, first)).status_code == 401
    async with db.transaction() as tx:
        row = await tx.fetch_one(live, {"u": uuid.UUID(me)})
        assert row and row["n"] == 0


async def test_an_old_cookie_does_not_survive_sign_out(client: AsyncClient) -> None:
    await sign_up(client, "manager")
    first = client.cookies.get("hv_refresh")
    assert (await client.post("/v1/identity/refresh")).status_code == 200
    assert (await client.post("/v1/identity/sign-out")).status_code == 204
    assert (await _refresh_with(client, first)).status_code == 401


async def test_sign_out_revokes_the_session(client: AsyncClient) -> None:
    await sign_up(client, "candidate")
    cookie = client.cookies.get("hv_refresh")
    r = await client.post("/v1/identity/sign-out")
    assert r.status_code == 204 and 'hv_refresh=""' in r.headers["set-cookie"]
    client.cookies.set("hv_refresh", cookie, path="/v1/identity")
    assert (await client.post("/v1/identity/refresh")).status_code == 401
    assert (await client.post("/v1/identity/refresh")).status_code == 401  # no cookie at all now


async def test_workspace_rename_is_for_managers(client: AsyncClient) -> None:
    mgr = await sign_up(client, "manager")
    r = await client.patch("/v1/identity/workspace", json={"name": "Hiring at Acme"},
                           headers={"authorization": f"Bearer {mgr['access_token']}"})
    assert r.status_code == 200 and r.json()["name"] == "Hiring at Acme"
    cand = await sign_up(client, "candidate")
    r = await client.patch("/v1/identity/workspace", json={"name": "x"},
                           headers={"authorization": f"Bearer {cand['access_token']}"})
    assert r.status_code == 403


async def test_rls_keeps_workspaces_apart(client: AsyncClient, db: Database) -> None:
    a = await sign_up(client, "manager")
    b = await sign_up(client, "manager")
    claims_a = {"sub": a["user"]["id"], "role": "manager", "workspace_id": a["user"]["workspace"]["id"]}
    async with db.transaction(claims_a) as tx:
        names = {r["id"] for r in await tx.fetch_all("select id from workspaces")}
        users = await tx.fetch_all("select id from users")
        profiles = {str(r["id"]) for r in await tx.fetch_all("select id from profiles")}
    assert names == {uuid.UUID(a["user"]["workspace"]["id"])}
    assert uuid.UUID(b["user"]["workspace"]["id"]) not in names
    assert users == []  # credentials are never visible to a user's transaction
    assert profiles == {a["user"]["id"]}


async def test_admin_from_the_cli_signs_in_as_admin(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app import cli

    addr = email()
    await cli.create_admin(addr, "Ops", PASSWORD)
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "admin" and r.json()["user"]["workspace"] is None


async def test_seed_creates_one_account_per_role_and_can_run_again(
        client: AsyncClient, capsys: pytest.CaptureFixture[str]) -> None:
    from app import cli

    await cli.seed()
    await cli.seed()
    out = capsys.readouterr().out
    assert out.count("exists") == 3
    for addr, _, role, workspace in cli.SEED_ACCOUNTS:
        r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": cli.SEED_PASSWORD})
        assert r.status_code == 200, r.text
        user = r.json()["user"]
        assert user["role"] == role
        assert (user["workspace"] or {}).get("name") == workspace


async def test_seed_is_refused_outside_local_and_test(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    from app import cli

    monkeypatch.setattr(cli, "get_settings", lambda: settings.model_copy(update={"app_env": "production"}))
    with pytest.raises(SystemExit, match="seed only runs"):
        await cli.seed()


def service_auth(settings: Settings, name: str, key) -> dict[str, str]:
    from hirevine_core.auth import issue_service_token

    s = settings.model_copy(update={"service_name": name, "service_signing_key": key.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'identity')}"}


async def test_internal_user_and_workspace_are_for_named_services(client: AsyncClient, settings: Settings) -> None:
    from tests.conftest import APPLICATION_SVC, LISTING_SVC

    manager = await sign_up(client, "manager", organisation="Acme Labs")
    user_id, ws_id = manager["user"]["id"], manager["user"]["workspace"]["id"]
    r = await client.get(f"/internal/users/{user_id}", headers=service_auth(settings, "application", APPLICATION_SVC))
    assert r.status_code == 200 and r.json()["display_name"] == manager["user"]["display_name"]
    r = await client.get(f"/internal/workspaces/{ws_id}", headers=service_auth(settings, "listing", LISTING_SVC))
    assert r.status_code == 200 and r.json()["name"] == "Acme Labs"
    # listing may not read users, and nobody reaches them without a service token
    assert (await client.get(f"/internal/users/{user_id}",
                             headers=service_auth(settings, "listing", LISTING_SVC))).status_code == 403
    assert (await client.get(f"/internal/users/{user_id}",
                             headers={"authorization": f"Bearer {manager['access_token']}"})).status_code in (401, 403)


async def test_sign_ups_are_counted_by_day_and_role(client: AsyncClient, settings: Settings, db: Database) -> None:
    from tests.conftest import ADMIN_SVC, LISTING_SVC

    # 19:00 UTC is already the next day in India.
    at = {"manager": datetime(2020, 1, 6, 19, tzinfo=UTC), "candidate": datetime(2020, 1, 6, 10, tzinfo=UTC)}
    for role, when in at.items():
        account = await sign_up(client, role)
        async with db.transaction(SYSTEM_CLAIMS) as tx:
            await tx.execute("update users set created_at = :t where id = :id",
                             {"t": when, "id": uuid.UUID(account["user"]["id"])})
    path = "/internal/admin/sign-ups?first=2020-01-06&last=2020-01-12"
    r = await client.get(path, headers=service_auth(settings, "admin", ADMIN_SVC))
    assert r.json()["items"] == [{"day": "2020-01-06", "role": "candidate", "n": 1},
                                 {"day": "2020-01-07", "role": "manager", "n": 1}]
    assert (await client.get(path, headers=service_auth(settings, "listing", LISTING_SVC))).status_code == 403


async def test_admin_pages_through_accounts_and_organisations(client: AsyncClient, settings: Settings,
                                                              db: Database) -> None:
    from tests.conftest import ADMIN_SVC

    admin, name = service_auth(settings, "admin", ADMIN_SVC), f"Paged {uuid.uuid4().hex[:8]}"
    people = [(await sign_up(client, "manager", organisation=f"{name} {i}"))["user"] for i in range(3)]
    ids = {"users": {p["id"] for p in people}, "workspaces": {p["workspace"]["id"] for p in people}}
    async with db.transaction(SYSTEM_CLAIMS) as tx:  # the same moment, so only the ID tells them apart
        for table, mine in ids.items():
            await tx.execute(f"update {table} set created_at = '2020-02-01' where id = any(:ids)",
                             {"ids": [uuid.UUID(i) for i in mine]})
    for path, expected in ids.items():
        url, seen, cursor = f"/internal/admin/{path}", [], ""
        for _ in expected:
            page = (await client.get(url, params={"q": name, "limit": 1, "cursor": cursor}, headers=admin)).json()
            seen += [r["id"] for r in page["items"]]
            cursor = page["next_cursor"]
        assert len(seen) == 3 and set(seen) == expected and cursor is None
        assert (await client.get(url, params={"limit": 101}, headers=admin)).status_code == 422
        # Without a search it is every one, newest first, and the page is full.
        page = (await client.get(url, params={"limit": 2}, headers=admin)).json()
        assert len(page["items"]) == 2 and page["next_cursor"]


async def test_admin_finds_suspends_and_reinstates_an_account(client: AsyncClient, settings: Settings) -> None:
    from tests.conftest import ADMIN_SVC, LISTING_SVC

    admin = service_auth(settings, "admin", ADMIN_SVC)
    addr = email()
    manager = await sign_up(client, "manager", addr=addr, organisation="Suspendable Ltd")
    user_id, ws_id = manager["user"]["id"], manager["user"]["workspace"]["id"]

    found = (await client.get(f"/internal/admin/users?q={addr[:12]}", headers=admin)).json()["items"]
    assert [u["id"] for u in found] == [user_id] and found[0]["workspace_name"] == "Suspendable Ltd"
    ws = (await client.get("/internal/admin/workspaces?q=Suspendable", headers=admin)).json()["items"]
    assert ws[0]["id"] == ws_id and ws[0]["admin_email"] == addr and ws[0]["people"] == 1

    r = await client.post(f"/internal/admin/users/{user_id}/status", headers=admin, json={"status": "disabled"})
    assert r.status_code == 200 and r.json()["status"] == "disabled"
    # Signed out everywhere, and sign-in says why
    assert (await client.post("/v1/identity/refresh")).status_code == 401
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})
    assert r.status_code == 403 and r.json()["code"] == "account_disabled"

    await client.post(f"/internal/admin/users/{user_id}/status", headers=admin, json={"status": "active"})
    assert (await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})).status_code == 200
    # Only the admin service may do this
    assert (await client.post(f"/internal/admin/users/{user_id}/status", json={"status": "disabled"},
                              headers=service_auth(settings, "listing", LISTING_SVC))).status_code == 403


async def test_admin_accounts_cannot_be_suspended_from_the_app(client: AsyncClient, settings: Settings,
                                                               db: Database) -> None:
    from app.repo import accounts
    from tests.conftest import ADMIN_SVC

    async with db.transaction() as tx:
        uid = await accounts.create_user(tx, email(), "x", "admin", "Ops")
    r = await client.post(f"/internal/admin/users/{uid}/status", headers=service_auth(settings, "admin", ADMIN_SVC),
                          json={"status": "disabled"})
    assert r.status_code == 409 and r.json()["code"] == "admin_account"


# ---- password reset links ------------------------------------------------------------------------


def admin_svc(settings: Settings) -> dict[str, str]:
    from tests.conftest import ADMIN_SVC

    return service_auth(settings, "admin", ADMIN_SVC)


async def reset_link(client: AsyncClient, settings: Settings, user_id: str):
    return await client.post(f"/internal/admin/users/{user_id}/password-reset", headers=admin_svc(settings))


async def test_a_reset_link_works_once_and_signs_out_everywhere(client: AsyncClient, settings: Settings) -> None:
    addr, new = email(), "a different battery"
    user = (await sign_up(client, "candidate", addr))["user"]
    for _ in range(settings.max_failed_logins):  # locked out, as someone who forgot would be
        await client.post("/v1/identity/sign-in", json={"email": addr, "password": "wrong"})
    old = (await reset_link(client, settings, user["id"])).json()["token"]
    token = (await reset_link(client, settings, user["id"])).json()["token"]

    async def reset(tok: str, password: str = new):
        return await client.post("/v1/identity/password-reset", json={"token": tok, "password": password})

    assert (await reset(old)).json()["code"] == "reset_link_ended"  # replaced by the newer link
    assert (await reset("made-up")).status_code == 410
    assert (await reset(token, "short")).json()["code"] == "weak_password"  # and the link still works
    assert (await reset(token)).status_code == 204
    assert (await reset(token)).status_code == 410
    assert (await client.post("/v1/identity/refresh")).status_code == 401
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": PASSWORD})
    assert r.status_code == 401
    r = await client.post("/v1/identity/sign-in", json={"email": addr, "password": new})
    assert r.status_code == 200


async def test_reset_links_expire_and_skip_suspended_accounts(client: AsyncClient, settings: Settings,
                                                              db: Database) -> None:
    user = (await sign_up(client, "manager"))["user"]
    token = (await reset_link(client, settings, user["id"])).json()["token"]
    async with db.transaction() as tx:
        await tx.execute("update password_reset_tokens set expires_at = now() where user_id = :u", {"u": user["id"]})
    r = await client.post("/v1/identity/password-reset", json={"token": token, "password": PASSWORD})
    assert r.status_code == 410

    token = (await reset_link(client, settings, user["id"])).json()["token"]
    await client.post(f"/internal/admin/users/{user['id']}/status", headers=admin_svc(settings),
                      json={"status": "disabled"})
    r = await client.post("/v1/identity/password-reset", json={"token": token, "password": PASSWORD})
    assert r.status_code == 410
    r = await reset_link(client, settings, user["id"])
    assert r.status_code == 409 and r.json()["code"] == "account_disabled"
    assert (await reset_link(client, settings, str(uuid.uuid4()))).status_code == 404


async def test_admin_passwords_are_not_reset_from_the_app(client: AsyncClient, settings: Settings,
                                                          db: Database) -> None:
    from app.repo import accounts

    async with db.transaction() as tx:
        admin = await accounts.create_user(tx, email(), "x", "admin", "Ops")
    r = await reset_link(client, settings, str(admin))
    assert r.status_code == 409 and r.json()["code"] == "admin_account"
