"""Invite links and password reset links: who may make and use them, and what the audit log keeps."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any

from httpx import AsyncClient

from hirevine_core.errors import Problem

from tests.conftest import FakeDownstream, auth
from tests.test_admin import user_row

NOW = datetime.now(UTC).isoformat()


def invite_row(**kw: Any) -> dict[str, Any]:
    return {"id": str(uuid.uuid4()), "email": "founder@acme.in", "listings": 5, "status": "open", "reason": "Pilot",
            "created_by": str(uuid.uuid4()), "created_at": NOW, "expires_at": NOW, "redeemed_at": None,
            "workspace_id": None} | kw


async def test_creating_an_invite_is_audited_without_its_code(client: AsyncClient, down: FakeDownstream) -> None:
    row = invite_row()
    down.on("identity", "GET", "/internal/admin/users?", [])
    down.on("plan", "POST", "/internal/invites", {"invite": row, "code": "secret-code"})
    body = {"email": "Founder@Acme.in", "listings": 5, "reason": "Pilot customer"}
    r = await client.post("/v1/admin/invites", headers=auth(), json=body)
    assert r.status_code == 201 and r.json()["code"] == "secret-code"
    assert r.headers["cache-control"] == "no-store"
    sent = next(c for c in down.calls if c[0] == "plan")[3]
    assert (sent["email"], sent["listings"], sent["expires_in_days"]) == ("founder@acme.in", 5, 14)
    entries = (await client.get(f"/v1/admin/audit?target_id={row['id']}", headers=auth())).json()["items"]
    assert [e["action"] for e in entries] == ["invite.created"] and "secret-code" not in json.dumps(entries)

    down.on("plan", "POST", f"/internal/invites/{row['id']}/revoke", row | {"status": "revoked"})
    r = await client.post(f"/v1/admin/invites/{row['id']}/cancel", headers=auth(), json={"reason": "Wrong address"})
    assert r.json()["status"] == "revoked"
    for role in ("manager", "candidate"):
        r = await client.post("/v1/admin/invites", headers=auth(role, workspace_id=uuid.uuid4()), json=body)
        assert r.status_code == 403


async def test_a_candidates_address_is_not_invited(client: AsyncClient, down: FakeDownstream) -> None:
    down.on("identity", "GET", "/internal/admin/users?",
            [user_row(uuid.uuid4(), email="founder@acme.in", role="candidate")])
    r = await client.post("/v1/admin/invites", headers=auth(),
                          json={"email": "founder@acme.in", "listings": 5, "reason": "Pilot customer"})
    assert r.status_code == 409 and r.json()["code"] == "not_a_manager"
    assert not [c for c in down.calls if c[0] == "plan"]


async def test_redeeming_uses_the_accounts_own_address(client: AsyncClient, down: FakeDownstream) -> None:
    me, ws = uuid.uuid4(), uuid.uuid4()
    down.on("identity", "GET", f"/internal/admin/users/{me}", user_row(me, email="founder@acme.in"))
    down.on("plan", "POST", "/internal/invites/redeem", {"listings": 5, "listings_quota": 7})
    r = await client.post("/v1/invites/redeem", headers=auth("manager", me, ws),
                          json={"code": "abc", "email": "someone@else.in"})
    assert r.json() == {"listings": 5, "listings_quota": 7}
    assert next(c for c in down.calls if c[0] == "plan")[3] == {
        "code": "abc", "email": "founder@acme.in", "user_id": str(me), "workspace_id": str(ws)}
    assert (await client.post("/v1/invites/redeem", headers=auth("candidate"), json={"code": "abc"})).status_code == 403
    assert (await client.post("/v1/invites/redeem", json={"code": "abc"})).status_code == 401

    # Reading an offer needs only the link, and a dead one says why.
    down.on("plan", "POST", "/internal/invites/check", Problem(410, "invite_expired", "This invite has expired"))
    r = await client.post("/v1/invites/check", json={"code": "abc"})
    assert r.status_code == 410 and r.json()["code"] == "invite_expired"


async def test_a_password_reset_link_is_audited_without_its_token(client: AsyncClient, down: FakeDownstream) -> None:
    target = uuid.uuid4()
    down.on("identity", "GET", "/internal/admin/users/", user_row(target))
    down.on("identity", "POST", f"/internal/admin/users/{target}/password-reset",
            {"token": "secret-token", "expires_at": NOW})
    r = await client.post(f"/v1/admin/users/{target}/password-reset", headers=auth(), json={})
    assert r.status_code == 422  # a reason is required
    r = await client.post(f"/v1/admin/users/{target}/password-reset", headers=auth(), json={"reason": "HV-1002"})
    assert r.status_code == 201 and r.json()["token"] == "secret-token" and r.json()["user"]["role"] == "manager"
    [entry] = (await client.get(f"/v1/admin/audit?target_id={target}", headers=auth())).json()["items"]
    assert entry["action"] == "user.password_reset_link" and "secret-token" not in json.dumps(entry)
