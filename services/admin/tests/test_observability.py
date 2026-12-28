"""Observability: live figures where we can read them, typed ones where we can't, and a warning before a limit."""

from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_core.db import SYSTEM_CLAIMS, Database

from app.config import Settings
from app.domain.vendors import Vendors, attempt
from app.main import build_app
from tests.conftest import FakeDownstream, FakeWeb, auth

PATH = "/v1/admin/observability"
ADMIN = SYSTEM_CLAIMS | {"role": "admin"}


@pytest.fixture(autouse=True)
async def nothing_read_yet(db: Database) -> None:
    async with db.transaction(ADMIN) as tx:
        await tx.execute("delete from vendor_readings")
        await tx.execute("delete from vendor_figures")


async def page(client: AsyncClient, query: str = "") -> dict:
    r = await client.get(PATH + query, headers=auth())
    assert r.status_code == 200, r.text
    return r.json()


def vendor(body: dict, key: str) -> dict:
    return next(v for v in body["vendors"] if v["key"] == key)


def figure(body: dict, key: str, name: str) -> dict:
    return next(f for f in vendor(body, key)["figures"] if f["key"] == name)


def deployment(project: str, state: str, minutes_ago: float, target: str | None = "production") -> dict:
    return {"name": project, "readyState": state, "target": target, "created": (time.time() - minutes_ago * 60) * 1000,
            "meta": {"githubCommitSha": "abc123", "githubCommitMessage": "Fix it\n\nBody"}, "inspectorUrl": "https://vercel.com/x"}


async def test_only_admins_see_it(client: AsyncClient) -> None:
    for role in ("manager", "candidate"):
        headers = auth(role, workspace_id=uuid.uuid4())
        for path in (PATH, f"{PATH}/services"):
            assert (await client.get(path, headers=headers)).status_code == 403


async def test_a_limit_shows_from_80_percent_and_a_failed_deployment_shows(
        client: AsyncClient, web: FakeWeb, down: FakeDownstream) -> None:
    web.answers = {
        "https://www.vercel-status.com/api/v2/status.json": {"status": {"indicator": "none", "description": "Fine"}},
        "https://status.supabase.com/api/v2/status.json": {"status": {"indicator": "major", "description": "Outage"}},
        "https://status.langfuse.com/api/v2/status.json": {"status": {"indicator": "none", "description": "Fine"}},
        "https://api.inngest.com/v2/account/usage": {"data": {"executions": "43515", "executionsLimit": "50000"}},
        "https://api.vercel.com/v6/deployments": {"deployments": [
            deployment("hirevine-plan", "READY", 5), deployment("hirevine-admin", "ERROR", 9),
            deployment("hirevine-plan", "ERROR", 30), deployment("hirevine", "ERROR", 40, target=None),
            deployment("hirevine", "READY", 3000)]},
        "https://api.github.com/repos/": {"workflow_runs": [
            {"name": n, "conclusion": c, "created_at": "2026-12-25T10:00:00Z", "head_sha": "abc", "html_url": "https://github.com/x"}
            for n, c in (("ci", "success"), ("ci", "failure"), ("migrate-production", "failure"))]},
    }
    down.on("screening", "GET", "/internal/ai-account", {
        "used": 11, "limit": 50, "credit": 5.04, "credit_limit": 5})
    down.on("analytics", "GET", "/internal/voice-minutes", {"minutes": 120})
    down.on("plan", "GET", "/internal/ai-usage", {
        "rows": [{"calls": 3, "cost_inr": 1.5}, {"calls": 2, "cost_inr": 0.25}]})
    body = await page(client)

    inngest = figure(body, "inngest", "executions")
    assert [inngest[k] for k in ("value", "limit", "level", "source")] == [43515, 50000, "warning", "live"]
    # The key is far under its own limit, but the account has nothing left.
    assert figure(body, "openrouter", "spend")["level"] == "ok"
    assert figure(body, "openrouter", "credit")["level"] == "over"
    assert figure(body, "livekit", "minutes")["level"] == "ok"
    assert figure(body, "supabase", "database")["value"] > 1
    assert figure(body, "vercel", "deployments")["value"] == 4
    connections = figure(body, "supabase", "connections")
    assert 0 < connections["value"] < connections["limit"]
    # How busy each one is, with no limit to warn about.
    busy = {(v["key"], f["key"]): (f["value"], f["level"])
            for v in body["vendors"] for f in v["figures"] if f["activity"]}
    assert busy == {("vercel", "failed"): (3, "unknown"), ("openrouter", "calls"): (5, "unknown"),
                    ("openrouter", "cost"): (1.75, "unknown"), ("github", "passed"): (33, "unknown")}
    health = {k: vendor(body, k)["health"] for k in ("vercel", "supabase", "langfuse", "sentry")}
    assert health == {"vercel": "ok", "supabase": "down", "langfuse": "ok", "sentry": "unknown"}
    assert vendor(body, "sentry")["missing_setting"] == "ADMIN_VENDOR_SENTRY_TOKEN"
    # Only what is wrong now: hirevine-plan and ci have since succeeded, and the third failure was a preview.
    assert [(a["area"], a["vendor"], a["title"], a["detail"], a["severe"]) for a in body["attention"]] == [
        ("releases", None, "hirevine-admin", "The latest production deployment failed", True),
        ("releases", None, "migrate-production", "The latest run on main failed", True),
        ("integrations", "supabase", "Supabase", "Outage", True),
        ("integrations", "openrouter", "OpenRouter", "Account credit used has reached its limit", True),
        ("integrations", "inngest", "Inngest", "Executions this month is over 80% of its limit", False)]
    assert body["problems"][2] == "Supabase: Outage"
    assert body["deployments"][0]["message"] == "Fix it" and body["deployments_connected"]
    # Each key goes to its own vendor and nowhere else.
    sent = {str(r.url.host): r.headers.get("authorization") for r in web.calls}
    assert {h: a for h, a in sent.items() if a} == {
        "api.vercel.com": "Bearer vercel-key", "api.inngest.com": "Bearer inngest-key"}
    assert "vercel-key" not in str(body)


@pytest.mark.parametrize(("chat", "resolved", "health", "text"), [
    ("operational", True, "ok", "All systems operational"),
    ("operational", False, "ok", "Errors on one model"),
    ("partial_outage", True, "degraded", "Partial outage"),
    ("major_outage", False, "down", "Errors on one model"),
    ("something_new", True, None, "The provider's response could not be read"),
])
async def test_openrouters_datadog_status_page(
        settings: Settings, web: FakeWeb, chat: str, resolved: bool, health: str | None, text: str) -> None:
    web.answers = {
        "https://status.openrouter.ai/api/v2": 403,
        "https://status.openrouter.ai/config.json": {
            "components": [
                {"name": "API", "type": "ComponentGroup", "components": [{"name": "Chat", "status": chat}]},
                {"name": "Web", "type": "Component", "status": "operational"}],
            "incidents": [{"title": "Errors on one model", "resolved": resolved}]},
    }
    _, value, error = await attempt("status:openrouter", Vendors(settings, web).fetch("status:openrouter"))
    assert (value, error) == (({"health": health, "text": text}, None) if health else (None, text))


async def test_posthog_is_up_when_it_answers_our_question(
        settings: Settings, web: FakeWeb, db: Database, down: FakeDownstream) -> None:
    """Its status page has nothing a program can read."""
    keyed = settings.model_copy(update={"posthog_project_id": "123", "posthog_api_key": "query-only"})
    app = build_app(keyed, db, None, down, Vendors(keyed, web))  # type: ignore[arg-type]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        web.answers = {"https://eu.posthog.com/api/projects/123/query/": {"results": [[2400]]}}
        body = await page(client)
        assert (vendor(body, "posthog")["health"], vendor(body, "posthog")["missing_setting"]) == ("ok", None)
        events = figure(body, "posthog", "events")
        assert (events["value"], events["limit"], events["source"]) == (2400, 1_000_000, "live")
        async with db.transaction(ADMIN) as tx:
            await tx.execute("update vendor_readings set checked_at = now() - interval '6 minutes'")
        web.answers = {"https://eu.posthog.com/": 401}
        body = await page(client)
        assert (vendor(body, "posthog")["health"], vendor(body, "posthog")["health_text"]) == (
            "unknown", "The access key was refused")
    assert not any("posthogstatus" in str(r.url) for r in web.calls)


async def test_answers_are_kept_and_a_failed_check_keeps_the_last_good_one(
        client: AsyncClient, web: FakeWeb, db: Database) -> None:
    usage = "https://api.inngest.com/v2/account/usage"
    web.answers = {usage: {"data": {"executions": "100", "executionsLimit": "50000"}}}
    await page(client)
    asked = len(web.calls)
    await page(client)
    await page(client, "?again=true")  # too soon even for "check again"
    assert len(web.calls) == asked

    async with db.transaction(ADMIN) as tx:
        await tx.execute("update vendor_readings set checked_at = now() - interval '6 minutes'")
    web.answers = {usage: 401}
    f = figure(await page(client), "inngest", "executions")
    assert (f["value"], f["source"], f["error"]) == (100, "live", "The access key was refused")


async def test_typing_in_a_figure(client: AsyncClient, db: Database) -> None:
    path = f"{PATH}/vendors/vercel/figures/cpu"
    body = (await client.put(path, headers=auth(), json={"value": 3.5})).json()
    f = figure(body, "vercel", "cpu")
    assert (f["source"], f["limit"], f["level"], f["old"]) == ("typed", 4, "warning", False)
    f = figure((await client.put(path, headers=auth(), json={"value": 3.5, "limit": 40})).json(), "vercel", "cpu")
    assert (f["limit"], f["own_limit"], f["level"]) == (40, 40, "ok")
    logged = (await client.get("/v1/admin/audit?action=vendor.figure_set", headers=auth())).json()["items"][0]
    assert logged["detail"] == {"figure": "cpu", "value": 3.5, "limit": 40}

    # Last month's figure says nothing about this month.
    async with db.transaction(ADMIN) as tx:
        await tx.execute("update vendor_figures set value_at = :t, max_value = 4",
                         {"t": datetime.now(UTC).replace(day=1) - timedelta(days=1)})
    f = figure(await page(client), "vercel", "cpu")
    assert f["old"] and f["level"] == "unknown"
    f = figure((await client.put(path, headers=auth(), json={})).json(), "vercel", "cpu")
    assert (f["value"], f["limit"], f["source"]) == (None, 4, "none")
    for bad in ({"value": -1}, {"limit": 0}):
        assert (await client.put(path, headers=auth(), json=bad)).status_code == 422
    assert (await client.put(f"{PATH}/vendors/vercel/figures/x", headers=auth(), json={})).status_code == 404


async def test_how_the_services_answer(client: AsyncClient, down: FakeDownstream) -> None:
    down.on("listing", "GET", "/internal/jobs", {"service": "listing", "failed": 0, "outbox_unsent": 2,
                                                 "outbox_oldest": None, "outbox_last_error": None})
    rows = {r["service"]: r for r in (await client.get(f"{PATH}/services", headers=auth())).json()["items"]}
    assert (rows["listing"]["state"], rows["listing"]["outbox_unsent"]) == ("ok", 2)
    assert (rows["plan"]["state"], rows["plan"]["ms"]) == ("down", None)
    assert rows["admin"]["state"] == "ok"
