"""Public routes under /v1/analytics (managers, their own workspace under RLS) and internal routes under /internal
(the admin service: AI and voice cost across the platform)."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Query, Request
from pydantic import AwareDatetime

from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_core.errors import Problem

from app.api import schemas
from app.config import Settings
from app.domain import metrics
from app.domain.clients import Services
from app.repo import facts

public = APIRouter(prefix="/v1/analytics", tags=["analytics"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)
Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _services(request: Request) -> Services:
    return request.app.state.services


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _claims(principal: Principal) -> dict[str, Any]:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    return principal.claims()


def _times(row: dict[str, Any] | None) -> schemas.AnalyticsListingTimes:
    if row is None:
        return schemas.AnalyticsListingTimes()
    return schemas.AnalyticsListingTimes(**{k: row.get(k) for k in schemas.AnalyticsListingTimes.model_fields})


@public.get("/listings/{listing_id}", response_model=schemas.ListingAnalytics, operation_id="analytics_listing")
async def listing(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.ListingAnalytics:
    """One listing: the funnel, completion, drop-off, time and scores per node, the pass rates (fairness view), AI
    agreement, frozen outcomes once closed, and applications per day."""
    async with _db(request).transaction(_claims(principal)) as tx:
        rows = await facts.listings(tx, [listing_id])
        apps = await facts.applications(tx, listing_id)
        runs = await facts.stage_runs(tx, listing_id)
    row = rows[0] if rows else None
    pipeline: list[dict[str, Any]] | None = None
    decisions: list[dict[str, Any]] = []
    # Only a listing this workspace can see is looked up in the other services (they read with system rights).
    if row is not None:
        services = _services(request)
        pipeline, decisions = await asyncio.gather(services.pipeline(listing_id), services.decisions([listing_id]))
    day = lambda k: row[k].astimezone(metrics.IST).date() if row and row.get(k) else None  # noqa: E731
    report = metrics.listing_report(apps, runs, pipeline, decisions, start=day("published_at"), end=day("closed_at"))
    return schemas.ListingAnalytics(listing_id=listing_id, times=_times(row), **report)


@public.get("/overview", response_model=schemas.Overview, operation_id="analytics_overview")
async def overview(request: Request, principal: Principal = Manager,
                   days: int = Query(30, ge=7, le=90)) -> schemas.Overview:
    """Every listing in the workspace: totals, applications per day over the last `days` (IST), the funnel across
    listings and one row per listing."""
    async with _db(request).transaction(_claims(principal)) as tx:
        rows = await facts.listings(tx)
        apps = await facts.applications(tx)
        runs = await facts.stage_runs(tx)
    decisions = await _services(request).decisions([r["listing_id"] for r in rows])
    return schemas.Overview(**overview_report(rows, apps, runs, decisions, days))


def overview_report(rows: list[dict[str, Any]], apps: list[dict[str, Any]], runs: list[dict[str, Any]],
                    decisions: list[dict[str, Any]], days: int, now: datetime | None = None) -> dict[str, Any]:
    end = metrics.today_ist(now)
    start = end - timedelta(days=days - 1)
    nodes = [metrics.node_stats(n, runs) for n in metrics.node_order(None, runs)]
    frozen = metrics.outcome_stats(decisions)
    team, agreed = sum(n["team_decisions"] for n in nodes), sum(n["agreed"] for n in nodes)
    by_listing: dict[uuid.UUID, dict[str, list[dict[str, Any]]]] = {}
    for r in rows:
        by_listing[r["listing_id"]] = {"apps": [], "runs": [], "decisions": []}
    for kind, items in (("apps", apps), ("runs", runs), ("decisions", decisions)):
        for it in items:
            lid = it["listing_id"] if not isinstance(it["listing_id"], str) else uuid.UUID(it["listing_id"])
            if lid in by_listing:
                by_listing[lid][kind].append(it)
    summaries = []
    for r in rows:
        mine = by_listing[r["listing_id"]]
        stats = [metrics.node_stats(n, mine["runs"]) for n in metrics.node_order(None, mine["runs"])]
        furthest = next((s for s in reversed(stats) if s["reached"]), None)
        reached_all, done_all = sum(s["reached"] for s in stats), sum(s["completed"] for s in stats)
        t_team, t_agreed = sum(s["team_decisions"] for s in stats), sum(s["agreed"] for s in stats)
        out = metrics.outcome_stats(mine["decisions"])
        summaries.append({
            "listing_id": r["listing_id"], "times": _times(r),
            "applicants": len(mine["apps"]),
            "withdrawn": sum(1 for a in mine["apps"] if a.get("withdrawn_at")),
            "in_pipeline": sum(1 for a in mine["apps"] if not a.get("withdrawn_at") and not a.get("released_at")),
            "furthest_node": furthest["label"] if furthest else None,
            "furthest_node_reached": furthest["reached"] if furthest else 0,
            "completion_rate": metrics.rate(done_all, reached_all),
            "agreement_rate": metrics.rate(t_agreed, t_team),
            "shortlisted": out["shortlisted"] if out else None,
        })
    released = [r for r in rows if r.get("released_at") and r.get("published_at")]
    return {
        "days": days,
        "listings": len(rows),
        "live": sum(1 for r in rows if r.get("published_at") and not r.get("closed_at") and not r.get("hidden")),
        "applicants": len(apps),
        "applicants_in_period": sum(1 for a in apps if a["applied_at"].astimezone(metrics.IST).date() >= start),
        "in_pipeline": sum(1 for a in apps if not a.get("withdrawn_at") and not a.get("released_at")),
        "released": sum(1 for a in apps if a.get("released_at")),
        "median_days_to_release": metrics.median(
            (r["released_at"] - r["published_at"]).total_seconds() / 86400 for r in released),
        "agreement": {"team_decisions": team, "agreed": agreed, "rate": metrics.rate(agreed, team)},
        "funnel": metrics.funnel(len(apps), nodes, frozen),
        "applications_per_day": metrics.per_day((a["applied_at"] for a in apps), start, end),
        "rows": summaries,
    }


# ---- internal: the admin service -----------------------------------------------------------------------------------


@internal.get("/ai-cost", response_model=schemas.AiCost)
async def ai_cost(request: Request, days: int = Query(30, ge=1, le=365), workspace_id: uuid.UUID | None = None,
                  caller: str = require_service("admin")) -> schemas.AiCost:
    """AI cost (priced as the plan service prices it) and voice minutes per listing, and per candidate, over the last
    `days`. Candidates are everyone who applied to the listing, whenever they applied."""
    settings = _settings(request)
    since = datetime.now(UTC) - timedelta(days=days)
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        rows = await facts.cost_by_listing(tx, since, workspace_id)
        ids = [r["listing_id"] for r in rows if r["listing_id"] is not None]
        candidates = await facts.candidates_by_listing(tx, ids)
        minutes = await facts.voice_minutes_by_listing(tx, ids)
    return schemas.AiCost(**cost_report(rows, candidates, minutes, settings.voice_price_inr_per_minute, days))


@internal.get("/voice-minutes")
async def voice_minutes(request: Request, since: AwareDatetime,
                        caller: str = require_service("admin")) -> dict[str, float]:
    """Minutes of voice interviews started since then, for the admin app's Observability page."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        return {"minutes": round(await facts.voice_minutes_since(tx, since), 1)}


def cost_report(rows: list[dict[str, Any]], candidates: dict[uuid.UUID, int], minutes: dict[uuid.UUID, float],
                voice_price: float, days: int) -> dict[str, Any]:
    listings = []
    for r in rows:
        lid = r["listing_id"]
        n = candidates.get(lid, 0) if lid else 0
        vm = round(minutes.get(lid, 0.0), 1) if lid else 0.0
        ai = float(r["cost_inr"] or 0)
        voice = round(vm * voice_price, 2)
        listings.append({
            "listing_id": lid, "workspace_id": r["workspace_id"], "candidates": n, "calls": int(r["calls"] or 0),
            "input_tokens": int(r["input_tokens"] or 0), "output_tokens": int(r["output_tokens"] or 0),
            "ai_cost_inr": round(ai, 2),
            "by_service": {k: round(float(v), 4) for k, v in (r["by_service"] or {}).items()},
            "voice_minutes": vm, "voice_cost_inr": voice,
            "cost_per_candidate_inr": round((ai + voice) / n, 2) if n else None,
        })
    listings.sort(key=lambda x: -(x["ai_cost_inr"] + x["voice_cost_inr"]))
    total_ai = sum(x["ai_cost_inr"] for x in listings)
    total_voice = sum(x["voice_cost_inr"] for x in listings)
    total_candidates = sum(x["candidates"] for x in listings)
    # Per candidate counts only listings that have candidates, so builder work on a listing nobody applied to yet
    # doesn't inflate it.
    with_candidates = [x for x in listings if x["candidates"]]
    spend = sum(x["ai_cost_inr"] + x["voice_cost_inr"] for x in with_candidates)
    return {
        "days": days, "ai_cost_inr": round(total_ai, 2),
        "voice_minutes": round(sum(x["voice_minutes"] for x in listings), 1),
        "voice_cost_inr": round(total_voice, 2), "candidates": total_candidates,
        "cost_per_candidate_inr": round(spend / total_candidates, 2) if total_candidates else None,
        "voice_price_inr_per_minute": voice_price, "listings": listings,
    }
