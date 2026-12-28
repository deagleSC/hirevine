"""The Observability page, under `/v1/admin/observability`: vendors with their health and usage, recent deployments,
and how our own services answer. A figure is live when we can read it, and typed in by an admin when we can't."""

from __future__ import annotations

import asyncio
import time
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal
from hirevine_core.errors import Problem

from app.api import schemas
from app.api.routes import Admin, _db, _down, _email, _own_jobs, _service_jobs
from app.domain.vendors import BY_KEY, FAILED, VENDORS, Figure, Vendor, Vendors, attempt
from app.repo import audit
from app.repo import vendors as repo

desk = APIRouter(prefix="/v1/admin/observability", tags=["admin"])

WARN_AT = 0.8
FRESH = timedelta(minutes=5)
# "Check again" can't make us ask the vendors more often than this.
AT_MOST = timedelta(seconds=20)
# A figure typed in longer ago than this is worth typing in again.
OLD_FIGURE = timedelta(days=14)
# Slower than this, a service was asleep or is struggling.
SLOW_MS = 3000


async def _read(request: Request, principal: Principal, max_age: timedelta) -> dict[str, dict[str, Any]]:
    """The latest answer from every source, asking again where ours is older than `max_age`."""
    vendors: Vendors = request.app.state.vendors
    down, db, now = _down(request), _db(request), datetime.now(UTC)
    month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    async def database() -> dict[str, Any]:
        async with db.transaction(principal.claims()) as tx:
            return await repo.database(tx)

    async def ai() -> dict[str, Any]:
        rows = (await down.call("plan", "GET", "/internal/ai-usage?days=30"))["rows"]
        return {"calls": sum(r["calls"] for r in rows), "cost_inr": round(sum(r["cost_inr"] for r in rows), 2)}

    # What our own services know: the AI services hold the OpenRouter key, and analytics has every interview.
    own = {
        "database": database,
        "ai": ai,
        "openrouter": lambda: down.call("screening", "GET", "/internal/ai-account"),
        "voice": lambda: down.call("analytics", "GET", f"/internal/voice-minutes?since={month:%Y-%m-%dT%H:%M:%SZ}"),
    }
    async with db.transaction(principal.claims()) as tx:
        known = await repo.readings(tx)
    stale = [s for s in [*vendors.sources(), *own] if s not in known or now - known[s]["checked_at"] > max_age]
    if not stale:
        return known
    answers = await asyncio.gather(*(attempt(s, own[s]() if s in own else vendors.fetch(s)) for s in stale))
    async with db.transaction(principal.claims()) as tx:
        for source, payload, error in sorted(answers, key=lambda a: a[0]):  # one order, so two pages can't deadlock
            await repo.save_reading(tx, source, payload, error)
        return await repo.readings(tx)


def _figure(vendor: Vendor, f: Figure, readings: dict[str, Any], typed: dict[str, Any] | None,
            connected: bool) -> schemas.AdminVendorFigure:
    source, _, name = (f.live or "").partition(".")
    reading = readings.get(source) if f.live and connected else None
    payload = (reading or {}).get("payload") or {}
    live = payload.get(name)
    value, at = (live, reading["read_at"]) if reading and live is not None else (
        (typed["value"], typed["value_at"]) if typed else (None, None))
    limit = (typed or {}).get("max_value") or payload.get(f"{name}_limit", payload.get("limit")) or f.limit
    now = datetime.now(UTC)
    typed_in = live is None and at is not None
    last_month = typed_in and f.monthly and (at.year, at.month) != (now.year, now.month)
    share = value / limit if value is not None and limit and not last_month else None
    return schemas.AdminVendorFigure(
        key=f.key, label=f.label, unit=f.unit, note=f.note, activity=f.activity, value=value, limit=limit, at=at,
        source="live" if live is not None else "typed" if value is not None else "none",
        level="unknown" if share is None else "over" if share >= 1 else "warning" if share >= WARN_AT else "ok",
        old=last_month or (typed_in and now - at > OLD_FIGURE),
        own_limit=(typed or {}).get("max_value"),
        error=reading["error"] if reading else None)


def _answered(reading: dict[str, Any] | None) -> dict[str, Any]:
    """Health for a vendor whose status page we can't read: whether it answered the last question we asked it."""
    if reading is None:
        return {"text": "Its status page can't be read automatically"}
    if reading["error"]:
        return {"text": reading["error"]}
    return {"health": "ok", "text": "Answered our last request"}


def _attention(vendors: list[schemas.AdminVendor], deployments: Iterable[dict[str, Any]],
               workflows: list[dict[str, Any]]) -> list[schemas.AdminAttention]:
    """What needs attention now, the severe first: releases that failed, vendors in trouble, and limits."""
    found = [schemas.AdminAttention(area="releases", vendor=None, title=b["project"], severe=True,
                                    detail="The latest production deployment failed")
             for b in deployments if b["state"] == "failed"]
    found += [schemas.AdminAttention(area="releases", vendor=None, title=w["name"], severe=True,
                                     detail="The latest run on main failed")
              for w in workflows if w["result"] in FAILED]
    found += [schemas.AdminAttention(area="integrations", vendor=v.key, title=v.name, detail=v.health_text,
                                     severe=v.health == "down")
              for v in vendors if v.health in ("degraded", "down")]
    limits = {"over": "has reached its limit", "warning": "is over 80% of its limit"}
    found += [schemas.AdminAttention(area="integrations", vendor=v.key, title=v.name,
                                     detail=f"{f.label} {limits[f.level]}", severe=f.level == "over")
              for v in vendors for f in v.figures if f.level in limits]
    return sorted(found, key=lambda a: not a.severe)


async def _vendors(request: Request, principal: Principal, max_age: timedelta) -> schemas.AdminObservability:
    readings = await _read(request, principal, max_age)
    async with _db(request).transaction(principal.claims()) as tx:
        typed = await repo.figures(tx)
    keyed = set(request.app.state.vendors.sources())
    rows = []
    for v in VENDORS:
        status = readings.get(f"status:{v.key}") or {}
        # A status page that stopped answering says nothing about now.
        known = (status.get("payload") or {}) if not status.get("error") else {}
        connected = v.setting is None or v.key in keyed
        if not v.status_api:
            known = _answered(readings.get(v.key) if connected else None)
        rows.append(schemas.AdminVendor(
            key=v.key, name=v.name, category=v.category, purpose=v.purpose, dashboard_url=v.dashboard,
            status_url=v.status_page, note=v.note,
            health=known.get("health", "unknown"),
            health_text=known.get("text") or status.get("error") or "Not checked yet",
            missing_setting=None if connected else v.setting,
            figures=[_figure(v, f, readings, typed.get((v.key, f.key)), connected) for f in v.figures]))
    vercel, github = readings.get("vercel") or {}, readings.get("github") or {}
    builds = (vercel.get("payload") or {}).get("deployments", []) if "vercel" in keyed else []
    latest: dict[str, dict[str, Any]] = {}
    for b in builds:  # newest first
        if b["production"]:
            latest.setdefault(b["project"], b)
    workflows = (github.get("payload") or {}).get("workflows", [])
    attention = _attention(rows, latest.values(), workflows)
    return schemas.AdminObservability(
        attention=attention, problems=[f"{a.title}: {a.detail}" for a in attention], vendors=rows,
        deployments=[schemas.AdminDeployment(**b) for b in builds[:20]],
        deployments_error=vercel.get("error") if "vercel" in keyed else None, deployments_connected="vercel" in keyed,
        workflows=[schemas.AdminWorkflowRun(**w) for w in workflows], workflows_error=github.get("error"),
        checked_at=min((readings[s]["checked_at"] for s in keyed if s in readings), default=None))


@desk.get("", response_model=schemas.AdminObservability, operation_id="admin_observability")
async def observability(request: Request, again: bool = Query(False, description="Ask the vendors now"),
                        principal: Principal = Admin) -> schemas.AdminObservability:
    return await _vendors(request, principal, AT_MOST if again else FRESH)


async def _timed(service: str, call: Any) -> schemas.AdminServiceHealth:
    began = time.perf_counter()
    jobs = await call
    ms = round((time.perf_counter() - began) * 1000)
    return schemas.AdminServiceHealth(
        service=service, state="down" if not jobs.reachable else "slow" if ms > SLOW_MS else "ok",
        ms=ms if jobs.reachable else None, failures=jobs.failed, outbox_unsent=jobs.outbox_unsent,
        outbox_oldest=jobs.outbox_oldest)


@desk.get("/services", response_model=schemas.AdminServiceHealthList, operation_id="admin_service_health")
async def services(request: Request, principal: Principal = Admin) -> schemas.AdminServiceHealthList:
    """Ask every service for its failed jobs and time the answer, which includes waking it and its database."""
    names = list(request.app.state.settings.job_service_urls)
    return schemas.AdminServiceHealthList.whole(list(await asyncio.gather(
        *(_timed(n, _service_jobs(request, n)) for n in names), _timed("admin", _own_jobs(request)))))


@desk.put("/vendors/{vendor}/figures/{figure}", response_model=schemas.AdminObservability,
          operation_id="admin_set_vendor_figure")
async def set_figure(vendor: str, figure: str, body: schemas.AdminSetVendorFigure, request: Request,
                     principal: Principal = Admin) -> schemas.AdminObservability:
    """Type in a figure from the vendor's dashboard, or our own limit. Leaving one out clears it."""
    if vendor not in BY_KEY or figure not in {f.key for f in BY_KEY[vendor].figures}:
        raise Problem(404, "not_found", "We don't keep that figure")
    email = await _email(request, principal.user_id)
    async with _db(request).transaction(principal.claims()) as tx:
        await repo.set_figure(tx, vendor, figure, body.value, body.limit)
        await audit.write(tx, actor_kind="admin", actor_id=principal.user_id, actor_email=email,
                          action="vendor.figure_set", target_type="vendor", target_id=vendor,
                          detail={"figure": figure, "value": body.value, "limit": body.limit})
    return await _vendors(request, principal, timedelta(days=1))
