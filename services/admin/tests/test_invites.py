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
    return {"id": str(uuid.uuid4()), "email": "founder@acme.in", "organisation": "Acme", "listings": 5,
            "status": "open", "role": "admin", "created_at": NOW, "expires_at": NOW, "accepted_at": None,
            "workspace_id": None} | kw


async def test_inviting_an_organisation_is_audited_without_the_code(client: AsyncClient, down: FakeDownstream) -> None:
    row = invite_row()
    down.on("identity", "POST", "/internal/admin/invites", {"invite": row, "code": "secret-code"})
    body = {"organisation": " Acme ", "email": "Founder@Acme.in", "listings": 5, "reason": "Pilot customer"}
    r = await client.post("/v1/admin/invites", headers=auth(), json=body)
    assert r.status_code == 201 and r.json()["code"] == "secret-code"
    assert r.headers["cache-control"] == "no-store"
    sent = next(c for c in down.calls if c[1] == "POST")[3]
    assert (sent["organisation"], sent["email"], sent["listings"], sent["expires_in_days"]) == (
        "Acme", "founder@acme.in", 5, 14)
    entries = (await client.get(f"/v1/admin/audit?target_id={row['id']}", headers=auth())).json()["items"]
    assert [e["action"] for e in entries] == ["invite.created"] and "secret-code" not in json.dumps(entries)

    down.on("identity", "POST", f"/internal/admin/invites/{row['id']}/cancel", row | {"status": "cancelled"})
    r = await client.post(f"/v1/admin/invites/{row['id']}/cancel", headers=auth(), json={"reason": "Wrong address"})
    assert r.json()["status"] == "cancelled"
    for role in ("manager", "candidate"):
        r = await client.post("/v1/admin/invites", headers=auth(role, workspace_id=uuid.uuid4()), json=body)
        assert r.status_code == 403


async def test_an_address_in_use_is_not_invited(client: AsyncClient, down: FakeDownstream) -> None:
    down.on("identity", "POST", "/internal/admin/invites", Problem(409, "email_taken", "Has an account"))
    r = await client.post("/v1/admin/invites", headers=auth(), json={
        "organisation": "Acme", "email": "founder@acme.in", "listings": 5, "reason": "Pilot customer"})
    assert r.status_code == 409 and r.json()["code"] == "email_taken"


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
