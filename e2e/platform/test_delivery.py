"""Phase 0 exit check against the running stack: a test event goes outbox → Inngest → consumer, and
is applied exactly once, even when Inngest delivers it again.

Runs only when the stack is up (`pnpm backend:up`, or `pnpm infra:up` + `pnpm dev:services`):

    HIREVINE_GATEWAY_URL=http://localhost:8080 uv run pytest e2e/platform
"""

from __future__ import annotations

import asyncio
import os
import subprocess
import uuid
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

GATEWAY = os.environ.get("HIREVINE_GATEWAY_URL", "")
PASSWORD = "correct horse battery"
ROOT = Path(__file__).resolve().parents[2]
INNGEST = os.environ.get("INNGEST_URL", "http://localhost:8288")

pytestmark = pytest.mark.skipif(not GATEWAY, reason="set HIREVINE_GATEWAY_URL to run against the running stack")


async def _wait_for_delivery(client: httpx.AsyncClient, ping_id: str, headers: dict[str, str]) -> dict:
    for _ in range(60):
        body = (await client.get(f"/v1/template/pings/{ping_id}", headers=headers)).json()
        if body["delivered"]:
            return body
        await asyncio.sleep(0.5)
    raise AssertionError("the event was not delivered within 30 seconds")


@pytest.fixture
def admin() -> str:
    """Admins are made only by the identity service's CLI."""
    email = f"phase0-admin-{uuid.uuid4().hex[:8]}@example.com"
    subprocess.run(["node", "scripts/create-admin.mjs", email, "Phase 0"], cwd=ROOT, check=True,  # noqa: S603, S607
                   env=os.environ | {"HIREVINE_ADMIN_PASSWORD": PASSWORD})
    return email


async def _invite(client: httpx.AsyncClient, admin: str, email: str) -> str:
    """Hiring accounts open only from an invite."""
    r = await client.post("/v1/identity/sign-in", json={"email": admin, "password": PASSWORD})
    assert r.status_code == 200, r.text
    r = await client.post("/v1/admin/invites", json={"organisation": "Phase 0", "email": email, "listings": 1,
                                                     "expires_in_days": 1, "reason": "Delivery check"},
                          headers={"authorization": f"Bearer {r.json()['access_token']}",
                                   "idempotency-key": str(uuid.uuid4())})
    assert r.status_code == 201, r.text
    return str(r.json()["code"])


async def test_event_is_delivered_exactly_once_through_inngest(admin: str) -> None:
    async with httpx.AsyncClient(base_url=GATEWAY, timeout=10) as client:
        email = f"phase0-{uuid.uuid4().hex[:8]}@example.com"
        code = await _invite(client, admin, email)
        r = await client.post("/v1/identity/sign-up", json={"email": email, "password": PASSWORD,
                                                            "display_name": "Phase 0", "role": "manager",
                                                            "invite_code": code})
        assert r.status_code == 201, r.text
        headers = {"authorization": f"Bearer {r.json()['access_token']}"}
        r_signup_workspace = r.json()["user"]["workspace"]["id"]

        r = await client.post("/v1/template/pings", headers=headers | {"idempotency-key": str(uuid.uuid4())})
        assert r.status_code == 201, r.text
        ping = await _wait_for_delivery(client, r.json()["id"], headers)
        assert ping["deliveries"] == 1
        event_id = ping["event_id"]

        # Inngest delivers at least once. Replay the same envelope as a new Inngest event (a new
        # Inngest ID, so Inngest itself doesn't drop it): the consumer's inbox must ignore it.
        workspace_id = r_signup_workspace
        envelope = {"specversion": "1.0", "id": event_id, "type": "platform.pinged", "version": 1, "source": "template",
                    "time": datetime.now(UTC).isoformat(), "workspace_id": workspace_id, "subject": ping["id"],
                    "correlation_id": uuid.uuid4().hex, "traceparent": None, "data": {"ping_id": ping["id"]}}
        async with httpx.AsyncClient(base_url=INNGEST, timeout=10) as inngest:
            for _ in range(2):
                sent = await inngest.post("/e/local", json={"name": "platform.pinged", "id": uuid.uuid4().hex,
                                                            "data": envelope})
                assert sent.status_code == 200, sent.text
        await asyncio.sleep(4)
        again = (await client.get(f"/v1/template/pings/{ping['id']}", headers=headers)).json()
        assert again["deliveries"] == 1 and again["event_id"] == event_id
