from __future__ import annotations

import asyncio
import uuid

import jwt
import pytest
from httpx import AsyncClient

from hirevine_core.auth import issue_service_token
from hirevine_core.db import Database
from hirevine_events import EventBus
from hirevine_events.consumers import handle
from hirevine_events.dispatcher import RecordingDispatcher
from hirevine_testing import access_token, new_keypair, rls_gaps

from app.config import Settings
from app.events.consumers import record_ping
from tests.conftest import ADMIN_SVC, BUILDER_SVC, KEYS, URLS, auth


def test_every_table_has_rls_and_a_policy() -> None:
    assert rls_gaps(URLS["admin"], "template") == []


async def test_health(client: AsyncClient) -> None:
    assert (await client.get("/healthz")).json()["status"] == "ok"
    assert (await client.get("/readyz")).json() == {"status": "ok", "database": "ok"}


async def test_requests_need_a_valid_token(client: AsyncClient) -> None:
    r = await client.get("/v1/template/whoami")
    assert r.status_code == 401
    assert r.headers["content-type"] == "application/problem+json"
    assert r.json()["code"] == "unauthenticated"

    # Same key ID, different key: the signature check fails.
    forged = access_token(new_keypair(KEYS.kid), user_id=uuid.uuid4(), role="manager")
    r = await client.get("/v1/template/whoami", headers={"authorization": f"Bearer {forged}"})
    assert r.status_code == 401 and r.json()["code"] == "invalid_token"

    expired = access_token(KEYS, user_id=uuid.uuid4(), role="manager", ttl=-10)
    r = await client.get("/v1/template/whoami", headers={"authorization": f"Bearer {expired}"})
    assert r.json()["code"] == "token_expired"


async def test_whoami_comes_from_the_token(client: AsyncClient) -> None:
    ws = uuid.uuid4()
    r = await client.get("/v1/template/whoami", headers=auth("manager", ws))
    body = r.json()
    assert r.status_code == 200 and body["role"] == "manager" and body["workspace_id"] == str(ws)
    assert body["trace_id"] and len(body["trace_id"]) == 32


async def test_candidates_cannot_create_pings(client: AsyncClient) -> None:
    r = await client.post("/v1/template/pings", headers=auth("candidate"))
    assert r.status_code == 403 and r.json()["code"] == "forbidden"


async def test_ping_writes_outbox_and_relays_after_commit(
    client: AsyncClient, dispatcher: RecordingDispatcher, db: Database
) -> None:
    ws = uuid.uuid4()
    r = await client.post("/v1/template/pings", headers=auth("manager", ws))
    assert r.status_code == 201
    ping = r.json()
    [event] = dispatcher.sent
    assert event.type == "platform.pinged" and event.source == "template"
    assert event.workspace_id == uuid.UUID(ping["workspace_id"]) == ws
    assert event.data == {"ping_id": ping["id"]} and event.subject == ping["id"]
    assert event.id.version == 7 and len(event.correlation_id) == 32
    async with db.transaction() as tx:
        row = await tx.fetch_one("select sent_at from outbox where id = :id", {"id": event.id})
    assert row and row["sent_at"] is not None


async def test_workspaces_are_isolated(client: AsyncClient) -> None:
    r = await client.post("/v1/template/pings", headers=auth("manager", uuid.uuid4()))
    ping_id = r.json()["id"]
    r = await client.get(f"/v1/template/pings/{ping_id}", headers=auth("manager", uuid.uuid4()))
    assert r.status_code == 404


async def test_consumer_applies_an_event_exactly_once(
    client: AsyncClient, dispatcher: RecordingDispatcher, db: Database
) -> None:
    ws = uuid.uuid4()
    headers = auth("manager", ws)
    ping_id = (await client.post("/v1/template/pings", headers=headers)).json()["id"]
    [event] = dispatcher.sent
    # Inngest delivers at least once: deliver the same event five times, concurrently.
    results = await asyncio.gather(*(handle(db, record_ping, event) for _ in range(5)))
    assert sorted(results) == [False, False, False, False, True]
    body = (await client.get(f"/v1/template/pings/{ping_id}", headers=headers)).json()
    assert body["delivered"] is True and body["deliveries"] == 1 and body["event_id"] == str(event.id)
    async with db.transaction() as tx:
        rows = await tx.fetch_all("select * from inbox where event_id = :id", {"id": event.id})
    assert len(rows) == 1 and rows[0]["consumer"] == "record-ping"


async def test_failed_send_is_picked_up_by_the_sweep(
    client: AsyncClient, dispatcher: RecordingDispatcher, bus: EventBus, db: Database
) -> None:
    await bus.sweep(older_than_seconds=0)  # clear anything left by earlier tests
    dispatcher.sent.clear()
    dispatcher.fail_next = 1
    r = await client.post("/v1/template/pings", headers=auth("manager", uuid.uuid4()))
    assert r.status_code == 201  # the request succeeds even though the bus is down
    assert dispatcher.sent == []
    async with db.transaction() as tx:
        row = await tx.fetch_one("select sent_at, attempts, last_error from outbox order by created_at desc limit 1")
    assert row and row["sent_at"] is None and row["attempts"] == 1 and "outage" in row["last_error"]
    assert await bus.sweep(older_than_seconds=0) == 1
    assert [e.data["ping_id"] for e in dispatcher.sent] == [r.json()["id"]]
    assert await bus.sweep(older_than_seconds=0) == 0


async def test_idempotency_key_replays_the_first_response(client: AsyncClient) -> None:
    headers = auth("manager", uuid.uuid4()) | {"idempotency-key": str(uuid.uuid4())}
    first = await client.post("/v1/template/pings", headers=headers)
    second = await client.post("/v1/template/pings", headers=headers)
    assert first.status_code == second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert second.headers.get("idempotent-replayed") == "true"
    reused = await client.post("/v1/template/pings", headers=headers, json={"different": True})
    assert reused.status_code == 422 and reused.json()["code"] == "idempotency_key_reused"


async def test_internal_routes_need_a_trusted_service_token(client: AsyncClient, settings: Settings) -> None:
    assert (await client.get("/internal/outbox/backlog")).status_code == 401
    good = issue_service_token(settings.model_copy(update={"service_name": "admin",
                                                           "service_signing_key": ADMIN_SVC.private_pem}), "template")
    r = await client.get("/internal/outbox/backlog", headers={"authorization": f"Bearer {good}"})
    assert r.status_code == 200 and "unsent" in r.json()
    untrusted = issue_service_token(settings.model_copy(update={"service_name": "builder",
                                                                "service_signing_key": BUILDER_SVC.private_pem}),
                                    "template")
    assert (await client.get("/internal/outbox/backlog",
                             headers={"authorization": f"Bearer {untrusted}"})).status_code == 403
    # A token signed with the wrong key, claiming to be admin.
    forged = jwt.encode({"iss": "admin", "aud": "svc:template", "iat": 0, "exp": 2**31}, BUILDER_SVC.private_pem,
                        algorithm="EdDSA")
    assert (await client.get("/internal/outbox/backlog",
                             headers={"authorization": f"Bearer {forged}"})).status_code == 401


def test_inngest_functions_are_registered(bus: EventBus) -> None:
    fns = {f.id: f for f in bus.functions()}
    assert set(fns) == {"hirevine-template-record-ping", "hirevine-template-outbox-sweep"}


async def test_inline_dispatcher_delivers_in_process(settings: Settings, db: Database) -> None:
    from httpx import ASGITransport

    from app.events.consumers import CONSUMERS
    from app.main import build_app

    inline = EventBus(settings.model_copy(update={"event_dispatcher": "inline"}), db, CONSUMERS)
    app = build_app(settings, db, inline)
    headers = auth("manager", uuid.uuid4())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        ping_id = (await c.post("/v1/template/pings", headers=headers)).json()["id"]
        await inline.dispatcher.drain()  # type: ignore[attr-defined]
        body = (await c.get(f"/v1/template/pings/{ping_id}", headers=headers)).json()
    assert body["delivered"] is True and body["deliveries"] == 1


@pytest.mark.parametrize("missing", ["role", "sub"])
async def test_tokens_missing_claims_are_refused(client: AsyncClient, missing: str) -> None:
    import time

    claims = {"iss": "hirevine-identity", "aud": "hirevine", "sub": str(uuid.uuid4()), "role": "manager",
              "iat": int(time.time()), "exp": int(time.time()) + 60, "typ": "access"}
    claims.pop(missing)
    tok = jwt.encode(claims, KEYS.private_pem, algorithm="EdDSA", headers={"kid": KEYS.kid})
    r = await client.get("/v1/template/whoami", headers={"authorization": f"Bearer {tok}"})
    assert r.status_code == 401


async def test_a_failed_consumer_shows_on_the_jobs_route_and_retries(settings: Settings, db: Database) -> None:
    """Every service gets these: a consumer that fails for good is kept with its error, and the admin
    service can list it and run it again (once; the inbox keeps a retry idempotent)."""
    from httpx import ASGITransport

    from app.events import consumers
    from app.main import build_app

    admin = {"authorization": "Bearer " + issue_service_token(
        settings.model_copy(update={"service_name": "admin", "service_signing_key": ADMIN_SVC.private_pem}),
        "template")}
    calls = {"n": 0}
    real = consumers.record_ping.handler

    async def flaky(tx, event):  # type: ignore[no-untyped-def]
        calls["n"] += 1
        if calls["n"] == 1:
            raise TimeoutError("database was slow")
        await real(tx, event)

    import dataclasses

    flaky_consumer = dataclasses.replace(consumers.record_ping, handler=flaky)
    inline = EventBus(settings.model_copy(update={"event_dispatcher": "inline"}), db, [flaky_consumer])
    app = build_app(settings, db, inline)
    headers = auth("manager", uuid.uuid4())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        ping_id = (await c.post("/v1/template/pings", headers=headers)).json()["id"]
        await inline.dispatcher.drain()  # type: ignore[attr-defined]
        failed = (await c.get("/internal/jobs", headers=admin)).json()["failed"]
        listed = (await c.get("/internal/jobs/failures", headers=admin)).json()["items"]
        assert failed == len(listed)
        mine = [f for f in listed if f["consumer"] == "record-ping"]
        assert len(mine) == 1 and "TimeoutError: database was slow" in mine[0]["error"]
        assert (await c.get(f"/v1/template/pings/{ping_id}", headers=headers)).json()["delivered"] is False

        r = await c.post(f"/internal/jobs/{mine[0]['id']}/retry", headers=admin)
        assert r.json()["status"] == "resolved"
        assert (await c.get(f"/v1/template/pings/{ping_id}", headers=headers)).json()["deliveries"] == 1
        again = await c.post(f"/internal/jobs/{mine[0]['id']}/retry", headers=admin)
        assert again.json()["status"] == "already_handled"
        listed = (await c.get("/internal/jobs/failures", headers=admin)).json()["items"]
        assert not [f for f in listed if f["id"] == mine[0]["id"]]
        assert (await c.get("/internal/jobs", headers=auth("admin"))).status_code in (401, 403)


async def test_rate_limit_counts_per_window_and_holds_under_concurrency(db: Database) -> None:
    import asyncio
    from datetime import UTC, datetime, timedelta

    from hirevine_core.errors import Problem
    from hirevine_core.ratelimit import Limit, hit

    key, limit = f"test:{uuid.uuid4()}", Limit(5, timedelta(minutes=1))
    now = datetime(2026, 12, 17, 10, 0, 30, tzinfo=UTC)
    results = await asyncio.gather(*(hit(db, key, limit, now=now) for _ in range(9)), return_exceptions=True)
    refused = [r for r in results if isinstance(r, Problem)]
    assert len(refused) == 4 and refused[0].status == 429 and refused[0].extra["retry_after"] == 31
    # The next window starts again
    assert await hit(db, key, limit, now=now + timedelta(minutes=1)) == 1
