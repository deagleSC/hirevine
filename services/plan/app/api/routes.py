"""Public routes under /v1/plan (a manager's own plan) and internal routes: the commands other services
call while a person waits (reserve a listing, admit an applicant, check the budget), and the admin
service's reads and changes. Internal routes never reach the gateway."""

from __future__ import annotations

import uuid
from datetime import timedelta

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.api import schemas
from app.config import Settings
from app.domain import invites, plan

public = APIRouter(prefix="/v1/plan", tags=["plan"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

Manager = require_role("manager")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _settings(request: Request) -> Settings:
    return request.app.state.settings


async def _usage(tx: Tx, workspace_id: uuid.UUID) -> schemas.PlanUsage:
    free = await plan.free_plan(tx)
    cap = await plan.applicant_cap(tx, workspace_id)
    counters = await tx.fetch_all(
        "select r.job_id, coalesce(c.applicants, 0) as applicants from listing_reservations r "
        "left join listing_counters c on c.job_id = r.job_id "
        "where r.workspace_id = :w and r.status = 'reserved' order by r.created_at", {"w": workspace_id})
    grants = await tx.fetch_all("select * from quota_grants where workspace_id = :w order by created_at desc",
                                {"w": workspace_id})
    caps = await tx.fetch_all("select * from applicant_cap_changes where workspace_id = :w "
                              "order by created_at desc", {"w": workspace_id})
    return schemas.PlanUsage(
        workspace_id=workspace_id, plan_code=free["code"], plan_name=free["name"],
        listings_used=len(counters), listings_quota=await plan.quota(tx, workspace_id),
        applicant_cap=cap, plan_applicant_cap=free["applicant_cap"],
        listings=[schemas.ListingUsage(listing_id=c["job_id"], applicants=c["applicants"], cap=cap,
                                       cap_reached=c["applicants"] >= cap) for c in counters],
        grants=[schemas.Grant(id=g["id"], listings=g["listings"], source=g["source"], reason=g["reason"],
                              actor_id=g["actor_id"], created_at=g["created_at"]) for g in grants],
        cap_changes=[schemas.CapChange(applicant_cap=c["applicant_cap"], reason=c["reason"],
                                       actor_id=c["actor_id"], created_at=c["created_at"]) for c in caps])


async def _budget_today(tx: Tx, settings: Settings, workspace_id: uuid.UUID | None) -> schemas.BudgetToday:
    s = await plan.budget_state(tx, settings, workspace_id)
    return schemas.BudgetToday(day=plan.today_ist(), workspace_spent_inr=round(s.workspace_spent, 2),
                               workspace_limit_inr=s.workspace_limit, platform_spent_inr=round(s.platform_spent, 2),
                               platform_limit_inr=s.platform_limit, allowed=s.allowed, scope=s.scope)


# ---- manager -------------------------------------------------------------------------------------


@public.get("/usage", response_model=schemas.PlanUsage, operation_id="plan_usage")
async def usage(request: Request, principal: Principal = Manager) -> schemas.PlanUsage:
    """Your plan: listings used of your quota, applicants per listing against the cap, and every grant."""
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    # The free grant is written by the service itself (system claims), then read under the manager's.
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        await plan.ensure_free_grant(tx, _bus(request), principal.workspace_id)
    async with _db(request).transaction(principal.claims()) as tx:
        return await _usage(tx, principal.workspace_id)


# ---- commands from other services ----------------------------------------------------------------


@internal.post("/reserve-listing", response_model=schemas.Reserved)
async def reserve_listing(body: schemas.ReserveListing, request: Request,
                          caller: str = require_service("listing")) -> schemas.Reserved:
    async with _db(request).transaction() as tx:
        ok = await plan.reserve_listing(tx, _bus(request), body.job_id, body.workspace_id)
        used, quota = await plan.listings_used(tx, body.workspace_id), await plan.quota(tx, body.workspace_id)
    if not ok:
        raise Problem(409, "plan_limit", f"Your plan allows {quota} listings",
                      listings_used=used, listings_quota=quota)
    return schemas.Reserved(reserved=True, listings_used=used, listings_quota=quota)


@internal.post("/release-listing", status_code=204)
async def release_listing(body: schemas.ReserveListing, request: Request,
                          caller: str = require_service("listing")) -> None:
    async with _db(request).transaction() as tx:
        await plan.release_listing(tx, body.job_id, body.workspace_id)


@internal.post("/admit-applicant", response_model=schemas.Admitted)
async def admit_applicant(body: schemas.AdmitApplicant, request: Request,
                          caller: str = require_service("application")) -> schemas.Admitted:
    async with _db(request).transaction() as tx:
        a = await plan.admit_applicant(tx, _bus(request), body.job_id, body.workspace_id, body.candidate_id)
    if not a.admitted:
        raise Problem(409, "applications_closed", "This job has reached its applicant limit",
                      applicants=a.applicants, cap=a.cap)
    return schemas.Admitted(admitted=True, applicants=a.applicants, cap=a.cap)


@internal.post("/release-applicant", status_code=204)
async def release_applicant(body: schemas.AdmitApplicant, request: Request,
                            caller: str = require_service("application")) -> None:
    async with _db(request).transaction() as tx:
        await plan.release_applicant(tx, body.job_id, body.candidate_id)


@internal.get("/budget", response_model=schemas.BudgetCheck)
async def budget(request: Request, workspace_id: uuid.UUID | None = None,
                 caller: str = require_service("builder", "screening", "assessment",
                                               "interview")) -> schemas.BudgetCheck:
    async with _db(request).transaction() as tx:
        s = await plan.budget_state(tx, _settings(request), workspace_id)
    return schemas.BudgetCheck(allowed=s.allowed, scope=s.scope, resets_at=plan.next_reset())


# ---- the admin service ---------------------------------------------------------------------------


@internal.get("/workspaces/{workspace_id}/plan", response_model=schemas.WorkspacePlan)
async def workspace_plan(workspace_id: uuid.UUID, request: Request,
                         caller: str = require_service("admin")) -> schemas.WorkspacePlan:
    async with _db(request).transaction() as tx:
        await plan.ensure_free_grant(tx, _bus(request), workspace_id)
        u = await _usage(tx, workspace_id)
        b = await _budget_today(tx, _settings(request), workspace_id)
    return schemas.WorkspacePlan(**u.model_dump(), budget=b)


@internal.post("/workspaces/summary", response_model=list[schemas.WorkspaceSummary])
async def workspaces_summary(body: schemas.WorkspaceIds, request: Request,
                             caller: str = require_service("admin")) -> list[schemas.WorkspaceSummary]:
    out = []
    async with _db(request).transaction() as tx:
        for w in body.workspace_ids:
            out.append(schemas.WorkspaceSummary(
                workspace_id=w, listings_used=await plan.listings_used(tx, w),
                listings_quota=await plan.quota(tx, w) or (await plan.free_plan(tx))["listing_grant"],
                applicant_cap=await plan.applicant_cap(tx, w),
                ai_spent_today_inr=round(await plan.spent(tx, plan.today_ist(), w), 2)))
    return out


@internal.post("/grants", response_model=schemas.Grant)
async def add_grant(body: schemas.AddGrant, request: Request,
                    caller: str = require_service("admin")) -> schemas.Grant:
    if body.listings == 0:
        raise Problem(422, "validation_failed", "Grant at least one listing")
    async with _db(request).transaction() as tx:
        if body.listings < 0 and await plan.quota(tx, body.workspace_id) + body.listings < 0:
            raise Problem(409, "quota_negative", "That would take the quota below zero")
        g = await plan.add_grant(tx, _bus(request), body.workspace_id, body.listings, body.actor_id, body.reason)
    return schemas.Grant(id=g["id"], listings=g["listings"], source=g["source"], reason=g["reason"],
                         actor_id=g["actor_id"], created_at=g["created_at"])


# ---- invite links (the admin service calls these, for its own app and for the person who was invited) ---


@internal.get("/invites", response_model=list[schemas.Invite])
async def list_invites(request: Request, limit: int = Query(200, ge=1, le=200),
                       caller: str = require_service("admin")) -> list[schemas.Invite]:
    async with _db(request).transaction() as tx:
        return [schemas.Invite.model_validate(r) for r in await invites.recent(tx, limit)]


@internal.post("/invites", response_model=schemas.NewInvite, status_code=201)
async def create_invite(body: schemas.CreateInvite, request: Request,
                        caller: str = require_service("admin")) -> schemas.NewInvite:
    async with _db(request).transaction() as tx:
        row, code = await invites.create(tx, email=body.email, listings=body.listings, reason=body.reason,
                                         expires_in_days=body.expires_in_days, actor_id=body.actor_id)
    return schemas.NewInvite(invite=schemas.Invite.model_validate(row), code=code)


@internal.post("/invites/check", response_model=schemas.InviteOffer)
async def check_invite(body: schemas.InviteCode, request: Request,
                       caller: str = require_service("admin")) -> schemas.InviteOffer:
    async with _db(request).transaction() as tx:
        row = await invites.open_invite(tx, body.code)
    return schemas.InviteOffer(email=row["email"], listings=row["listings"], expires_at=row["expires_at"])


@internal.post("/invites/redeem", response_model=schemas.Redeemed)
async def redeem_invite(body: schemas.RedeemInvite, request: Request,
                        caller: str = require_service("admin")) -> schemas.Redeemed:
    async with _db(request).transaction() as tx:
        grant = await invites.redeem(tx, _bus(request), code=body.code, email=body.email, user_id=body.user_id,
                                     workspace_id=body.workspace_id)
        return schemas.Redeemed(listings=grant["listings"], listings_quota=await plan.quota(tx, body.workspace_id))


@internal.post("/invites/{invite_id}/revoke", response_model=schemas.Invite)
async def revoke_invite(invite_id: uuid.UUID, request: Request,
                        caller: str = require_service("admin")) -> schemas.Invite:
    async with _db(request).transaction() as tx:
        return schemas.Invite.model_validate(await invites.revoke(tx, invite_id))


@internal.post("/applicant-caps", status_code=204)
async def set_applicant_cap(body: schemas.SetCap, request: Request,
                            caller: str = require_service("admin")) -> None:
    async with _db(request).transaction() as tx:
        await plan.set_applicant_cap(tx, body.workspace_id, body.applicant_cap, body.actor_id, body.reason)


@internal.post("/budgets", status_code=204)
async def set_budget(body: schemas.SetBudget, request: Request, caller: str = require_service("admin")) -> None:
    async with _db(request).transaction() as tx:
        await plan.set_budget(tx, body.workspace_id, body.limit_inr, body.actor_id, body.reason)


@internal.get("/ai-usage", response_model=schemas.AiUsage)
async def ai_usage(request: Request, days: int = Query(14, ge=1, le=90), workspace_id: uuid.UUID | None = None,
                   caller: str = require_service("admin")) -> schemas.AiUsage:
    since = plan.today_ist() - timedelta(days=days - 1)
    where = "and workspace_id = :w" if workspace_id else ""
    async with _db(request).transaction() as tx:
        rows = await tx.fetch_all(
            "select day, workspace_id, service, task, model, sum(calls) as calls, sum(input_tokens) as input_tokens, "
            "sum(output_tokens) as output_tokens, sum(cost_inr) as cost_inr from ai_usage "
            f"where day >= :since {where} group by day, workspace_id, service, task, model "
            "order by day desc, cost_inr desc", {"since": since, "w": workspace_id})
        today = await _budget_today(tx, _settings(request), workspace_id)
        overrides = await tx.fetch_all(
            "select distinct on (workspace_id) * from ai_budget_changes order by workspace_id, created_at desc")
    return schemas.AiUsage(
        days=days, today=today, workspace_default_limit_inr=_settings(request).ai_budget_workspace_inr,
        rows=[schemas.UsageRow(**{**r, "calls": int(r["calls"]), "input_tokens": int(r["input_tokens"]),
                                  "output_tokens": int(r["output_tokens"]), "cost_inr": float(r["cost_inr"])})
              for r in rows],
        budget_overrides=[schemas.BudgetOverride(workspace_id=o["workspace_id"], limit_inr=float(o["limit_inr"]),
                                                 reason=o["reason"], actor_id=o["actor_id"],
                                                 created_at=o["created_at"]) for o in overrides])
