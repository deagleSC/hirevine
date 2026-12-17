"""The plan rules. Every function runs inside the caller's (system) transaction.

- Listing quota: the sum of a workspace's grants. A listing takes a slot on its first publish and keeps it
  when it closes; only the publish saga's compensation releases a slot. Reservations for one workspace
  are decided one at a time under a transaction-level advisory lock, so two publishes can't both take the
  last slot.
- Applicant cap: the latest admin change for the workspace, else the plan's 200. Admissions to one listing
  are decided one at a time on its locked counter row, and one candidate counts once per listing.
- AI budgets: today's (IST) priced usage against the latest admin limit, else the default, for the
  workspace and for the platform.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import EventBus

from app.config import Settings

IST = timezone(timedelta(hours=5, minutes=30), "IST")
FREE = "free"


def today_ist(now: datetime | None = None) -> date:
    return (now or datetime.now(IST)).astimezone(IST).date()


def next_reset(now: datetime | None = None) -> datetime:
    return datetime.combine(today_ist(now) + timedelta(days=1), time(0), IST)


async def _lock(tx: Tx, key: str) -> None:
    await tx.execute("select pg_advisory_xact_lock(hashtextextended(:k, 0))", {"k": key})


async def free_plan(tx: Tx) -> dict[str, Any]:
    row = await tx.fetch_one("select * from plans where code = :c", {"c": FREE})
    assert row is not None
    return row


async def ensure_free_grant(tx: Tx, bus: EventBus, workspace_id: uuid.UUID) -> None:
    """Every workspace gets the free plan's listings once: on workspace.created, or the first time its
    plan is read (for workspaces made before the plan service existed)."""
    plan = await free_plan(tx)
    row = await tx.fetch_one(
        "insert into quota_grants (workspace_id, listings, source, plan_code, reason) "
        "values (:w, :n, 'free_plan', :p, 'Free plan') on conflict do nothing returning id",
        {"w": workspace_id, "n": plan["listing_grant"], "p": FREE})
    if row:
        await bus.publish(tx, bus.event("quota.granted", subject=row["id"], workspace_id=workspace_id,
                                        data={"grant_id": row["id"], "listings": plan["listing_grant"],
                                              "source": "free_plan"}))


async def quota(tx: Tx, workspace_id: uuid.UUID) -> int:
    row = await tx.fetch_one("select coalesce(sum(listings), 0) as n from quota_grants where workspace_id = :w",
                             {"w": workspace_id})
    return max(0, int(row["n"])) if row else 0


async def listings_used(tx: Tx, workspace_id: uuid.UUID) -> int:
    row = await tx.fetch_one("select count(*) as n from listing_reservations where workspace_id = :w "
                             "and status = 'reserved'", {"w": workspace_id})
    return int(row["n"]) if row else 0


async def applicant_cap(tx: Tx, workspace_id: uuid.UUID) -> int:
    row = await tx.fetch_one("select applicant_cap from applicant_cap_changes where workspace_id = :w "
                             "order by created_at desc limit 1", {"w": workspace_id})
    return int(row["applicant_cap"]) if row else int((await free_plan(tx))["applicant_cap"])


# ---- listings ------------------------------------------------------------------------------------


async def reserve_listing(tx: Tx, bus: EventBus, job_id: uuid.UUID, workspace_id: uuid.UUID) -> bool:
    await _lock(tx, f"plan:workspace:{workspace_id}")
    await ensure_free_grant(tx, bus, workspace_id)
    mine = await tx.fetch_one("select status, workspace_id from listing_reservations where job_id = :j",
                              {"j": job_id})
    if mine and mine["status"] == "reserved":
        return mine["workspace_id"] == workspace_id
    if await listings_used(tx, workspace_id) >= await quota(tx, workspace_id):
        return False
    await tx.execute(
        "insert into listing_reservations (job_id, workspace_id, status) values (:j, :w, 'reserved') "
        "on conflict (job_id) do update set status = 'reserved', updated_at = now()",
        {"j": job_id, "w": workspace_id})
    return True


async def release_listing(tx: Tx, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
    await tx.execute("update listing_reservations set status = 'released', updated_at = now() "
                     "where job_id = :j and workspace_id = :w", {"j": job_id, "w": workspace_id})


# ---- applicants ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Admission:
    admitted: bool
    applicants: int
    cap: int


async def admit_applicant(tx: Tx, bus: EventBus, job_id: uuid.UUID, workspace_id: uuid.UUID,
                          candidate_id: uuid.UUID) -> Admission:
    await tx.execute("insert into listing_counters (job_id, workspace_id) values (:j, :w) on conflict do nothing",
                     {"j": job_id, "w": workspace_id})
    counter = await tx.fetch_one("select * from listing_counters where job_id = :j for update", {"j": job_id})
    assert counter is not None
    cap = await applicant_cap(tx, workspace_id)
    seen = await tx.fetch_one("select status from listing_admissions where job_id = :j and candidate_id = :c",
                              {"j": job_id, "c": candidate_id})
    if seen and seen["status"] == "admitted":
        return Admission(True, counter["applicants"], cap)
    if counter["applicants"] >= cap:
        return Admission(False, counter["applicants"], cap)
    await tx.execute(
        "insert into listing_admissions (job_id, candidate_id, workspace_id, status) values (:j, :c, :w, 'admitted') "
        "on conflict (job_id, candidate_id) do update set status = 'admitted'",
        {"j": job_id, "c": candidate_id, "w": workspace_id})
    applicants = counter["applicants"] + 1
    reached = applicants >= cap and counter["cap_reached_at"] is None
    await tx.execute("update listing_counters set applicants = :n, updated_at = now(), "
                     "cap_reached_at = case when :r then now() else cap_reached_at end where job_id = :j",
                     {"n": applicants, "r": reached, "j": job_id})
    if reached:
        await bus.publish(tx, bus.event("listing.cap_reached", subject=job_id, workspace_id=workspace_id,
                                        data={"listing_id": job_id, "applicants": applicants, "cap": cap}))
    return Admission(True, applicants, cap)


async def release_applicant(tx: Tx, job_id: uuid.UUID, candidate_id: uuid.UUID) -> None:
    """Only the apply saga's compensation calls this: a withdrawn application still counts."""
    row = await tx.fetch_one("update listing_admissions set status = 'released' where job_id = :j "
                             "and candidate_id = :c and status = 'admitted' returning job_id",
                             {"j": job_id, "c": candidate_id})
    if row:
        await tx.execute("update listing_counters set applicants = greatest(applicants - 1, 0), "
                         "updated_at = now() where job_id = :j", {"j": job_id})


# ---- admin changes -------------------------------------------------------------------------------


async def add_grant(tx: Tx, bus: EventBus, workspace_id: uuid.UUID, listings: int, actor_id: uuid.UUID,
                    reason: str, source: str = "admin") -> dict[str, Any]:
    await _lock(tx, f"plan:workspace:{workspace_id}")
    await ensure_free_grant(tx, bus, workspace_id)
    row = await tx.fetch_one(
        "insert into quota_grants (workspace_id, listings, source, actor_id, reason) "
        "values (:w, :n, :s, :a, :r) returning *",
        {"w": workspace_id, "n": listings, "s": source, "a": actor_id, "r": reason})
    assert row is not None
    if listings > 0:
        await bus.publish(tx, bus.event("quota.granted", subject=row["id"], workspace_id=workspace_id,
                                        data={"grant_id": row["id"], "listings": listings, "source": source}))
    return row


async def set_applicant_cap(tx: Tx, workspace_id: uuid.UUID, cap: int, actor_id: uuid.UUID, reason: str) -> None:
    await tx.execute("insert into applicant_cap_changes (workspace_id, applicant_cap, actor_id, reason) "
                     "values (:w, :c, :a, :r)", {"w": workspace_id, "c": cap, "a": actor_id, "r": reason})
    # Listings under the new cap open again, and tell the manager again if they fill up.
    await tx.execute("update listing_counters set cap_reached_at = null where workspace_id = :w and applicants < :c",
                     {"w": workspace_id, "c": cap})


async def set_budget(tx: Tx, workspace_id: uuid.UUID | None, limit_inr: float, actor_id: uuid.UUID,
                     reason: str) -> None:
    await tx.execute("insert into ai_budget_changes (workspace_id, limit_inr, actor_id, reason) "
                     "values (:w, :l, :a, :r)", {"w": workspace_id, "l": limit_inr, "a": actor_id, "r": reason})


# ---- AI budgets ----------------------------------------------------------------------------------


async def budget_limit(tx: Tx, settings: Settings, workspace_id: uuid.UUID | None) -> float:
    where = "workspace_id = :w" if workspace_id else "workspace_id is null"
    row = await tx.fetch_one(f"select limit_inr from ai_budget_changes where {where} "
                             "order by created_at desc limit 1", {"w": workspace_id})
    if row:
        return float(row["limit_inr"])
    return settings.ai_budget_workspace_inr if workspace_id else settings.ai_budget_platform_inr


async def spent(tx: Tx, day: date, workspace_id: uuid.UUID | None) -> float:
    where = "and workspace_id = :w" if workspace_id else ""
    row = await tx.fetch_one(f"select coalesce(sum(cost_inr), 0) as s from ai_usage where day = :d {where}",
                             {"d": day, "w": workspace_id})
    return float(row["s"]) if row else 0.0


@dataclass(frozen=True)
class BudgetState:
    allowed: bool
    scope: str | None
    workspace_spent: float
    workspace_limit: float
    platform_spent: float
    platform_limit: float


async def budget_state(tx: Tx, settings: Settings, workspace_id: uuid.UUID | None,
                       day: date | None = None) -> BudgetState:
    d = day or today_ist()
    p_spent, p_limit = await spent(tx, d, None), await budget_limit(tx, settings, None)
    w_spent = await spent(tx, d, workspace_id) if workspace_id else 0.0
    w_limit = await budget_limit(tx, settings, workspace_id) if workspace_id else 0.0
    scope = None
    if p_spent >= p_limit:
        scope = "platform"
    elif workspace_id and w_spent >= w_limit:
        scope = "workspace"
    return BudgetState(scope is None, scope, w_spent, w_limit, p_spent, p_limit)


def cost_inr(settings: Settings, model: str, input_tokens: int, output_tokens: int) -> Decimal:
    pin, pout = settings.price(model)
    return Decimal(str(round((input_tokens * pin + output_tokens * pout) / 1_000_000, 4)))


async def record_usage(tx: Tx, bus: EventBus, settings: Settings, event_id: uuid.UUID,
                       workspace_id: uuid.UUID | None, data: dict[str, Any], when: datetime) -> None:
    day = today_ist(when)
    for item in data["items"]:
        await tx.execute(
            "insert into ai_usage (event_id, day, workspace_id, service, task, model, calls, input_tokens, "
            "output_tokens, cost_inr) values (:e, :d, :w, :s, :t, :m, :c, :i, :o, :cost) "
            "on conflict (event_id, task, model) do nothing",
            {"e": event_id, "d": day, "w": workspace_id, "s": data["service"], "t": item["task"],
             "m": item["model"], "c": item["calls"], "i": item["input_tokens"], "o": item["output_tokens"],
             "cost": cost_inr(settings, item["model"], item["input_tokens"], item["output_tokens"])})
    state = await budget_state(tx, settings, workspace_id, day)
    over: list[tuple[str, str, float, float, uuid.UUID | None]] = []
    if state.platform_spent >= state.platform_limit:
        over.append(("platform", "platform", state.platform_spent, state.platform_limit, None))
    if workspace_id and state.workspace_spent >= state.workspace_limit:
        over.append(("workspace", str(workspace_id), state.workspace_spent, state.workspace_limit, workspace_id))
    for scope, key, s, limit, ws in over:
        fresh = await tx.fetch_one("insert into ai_budget_alerts (day, scope_key) values (:d, :k) "
                                   "on conflict do nothing returning day", {"d": day, "k": key})
        if fresh:
            await bus.publish(tx, bus.event("budget.exceeded", subject=key, workspace_id=ws,
                                            data={"scope": scope, "day": day, "spent_inr": round(s, 2),
                                                  "limit_inr": round(limit, 2)}))
