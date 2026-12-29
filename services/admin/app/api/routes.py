"""The admin API under /v1/admin, for the admin app (admin role only).

Every change goes through the owning service's internal API: that service makes the change and
publishes its event. This service then writes the audit log entry, with the admin and the reason.
Reads pass through, merged where a page needs two services.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any
from urllib.parse import urlencode

from fastapi import APIRouter, Query, Request, Response

from hirevine_core.auth import Principal, require_role
from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, Ids, PageLimit, PageNumber, decode, turn

from app.api import schemas
from app.domain.clients import Downstream
from app.repo import audit

public = APIRouter(prefix="/v1/admin", tags=["admin"])
Admin = require_role("admin")


def _db(request: Request) -> Database:
    return request.app.state.db


def _down(request: Request) -> Downstream:
    return request.app.state.downstream


def _client_ip(request: Request) -> str:
    # Vercel and the local gateway set x-forwarded-for; the first entry is the client.
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


async def _email(request: Request, user_id: uuid.UUID) -> str | None:
    """Someone's email for the audit log, cached per process (admins, and managers who change their team, are few)."""
    cache: dict[uuid.UUID, str] = request.app.state.admin_emails
    if user_id not in cache:
        try:
            cache[user_id] = (await _down(request).call("identity", "GET", f"/internal/admin/users/{user_id}"))["email"]
        except Problem:
            return None
    return cache[user_id]


async def _audit(
    request: Request,
    principal: Principal,
    action: str,
    target_type: str,
    target_id: Any,
    reason: str,
    workspace_id: uuid.UUID | None = None,
    detail: dict[str, Any] | None = None,
) -> None:
    email = await _email(request, principal.user_id)
    async with _db(request).transaction(principal.claims()) as tx:
        await audit.write(
            tx,
            actor_kind="admin",
            actor_id=principal.user_id,
            actor_email=email,
            action=action,
            target_type=target_type,
            target_id=target_id,
            workspace_id=workspace_id,
            reason=reason,
            detail=detail,
        )


def _qs(**params: Any) -> str:
    """A query string from the parameters that are set, encoded."""
    clean = {k: (str(v).lower() if isinstance(v, bool) else v) for k, v in params.items() if v not in (None, "")}
    return f"?{urlencode(clean, doseq=True)}" if clean else ""


async def _entries(request: Request, rows: list[dict[str, Any]]) -> list[schemas.AdminAuditEntry]:
    """Entries to show. What an organisation's own admin did came as an event, which carries no addresses."""
    actors = {r["actor_id"] for r in rows if r["actor_kind"] == "manager"}
    emails = dict(zip(actors, await asyncio.gather(*(_email(request, a) for a in actors)), strict=True))
    fields = schemas.AdminAuditEntry.model_fields
    return [schemas.AdminAuditEntry(**{k: r[k] for k in fields}
                                    | {"actor_email": r["actor_email"] or emails.get(r["actor_id"])}) for r in rows]


# ---- overview ------------------------------------------------------------------------------------


@public.get("/overview", response_model=schemas.AdminOverview, operation_id="admin_overview")
async def overview(request: Request, principal: Principal = Admin) -> schemas.AdminOverview:
    usage, jobs_ = await asyncio.gather(_down(request).call("plan", "GET", "/internal/ai-usage?days=1"), _jobs(request))
    async with _db(request).transaction(principal.claims()) as tx:
        recent = await audit.page(tx, action=None, target_id=None, workspace_id=None, before=None, limit=8)
    return schemas.AdminOverview(
        ai_today=usage["today"],
        open_failures=sum(j.failed for j in jobs_),
        outbox_unsent=sum(j.outbox_unsent for j in jobs_),
        services_down=[j.service for j in jobs_ if not j.reachable],
        recent=await _entries(request, recent),
    )


# ---- users ---------------------------------------------------------------------------------------


@public.get("/users", response_model=schemas.AdminUserPage, operation_id="admin_users")
async def users(
    request: Request,
    q: str = Query("", max_length=120),
    role: str | None = None,
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminUserPage:
    """Accounts, newest first."""
    path = f"/internal/admin/users{_qs(q=q, role=role, cursor=cursor, page=page, limit=limit)}"
    return await _down(request).call("identity", "GET", path)


@public.get("/users/{user_id}", response_model=schemas.AdminUser, operation_id="admin_user")
async def user(user_id: uuid.UUID, request: Request, principal: Principal = Admin) -> schemas.AdminUser:
    return await _down(request).call("identity", "GET", f"/internal/admin/users/{user_id}")


async def _set_status(
    request: Request, principal: Principal, user_id: uuid.UUID, status: str, reason: str
) -> schemas.AdminUser:
    if user_id == principal.user_id:
        raise Problem(409, "own_account", "You cannot change your own account here")
    out = schemas.AdminUser(
        **await _down(request).call("identity", "POST", f"/internal/admin/users/{user_id}/status", {"status": status})
    )
    await _audit(
        request,
        principal,
        "user.suspended" if status == "disabled" else "user.reinstated",
        "user",
        user_id,
        reason,
        out.workspace_id,
        {"email": out.email, "role": out.role},
    )
    return out


@public.post("/users/{user_id}/suspend", response_model=schemas.AdminUser, operation_id="admin_suspend_user")
async def suspend(
    user_id: uuid.UUID, body: schemas.AdminWithReason, request: Request, principal: Principal = Admin
) -> schemas.AdminUser:
    """Suspend an account: sign-in is refused and every session ends."""
    return await _set_status(request, principal, user_id, "disabled", body.reason)


@public.post("/users/{user_id}/reinstate", response_model=schemas.AdminUser, operation_id="admin_reinstate_user")
async def reinstate(
    user_id: uuid.UUID, body: schemas.AdminWithReason, request: Request, principal: Principal = Admin
) -> schemas.AdminUser:
    return await _set_status(request, principal, user_id, "active", body.reason)


@public.post("/users/{user_id}/password-reset", response_model=schemas.AdminPasswordReset, status_code=201,
             operation_id="admin_reset_password")
async def reset_password(
    user_id: uuid.UUID, body: schemas.AdminWithReason, request: Request, response: Response,
    principal: Principal = Admin
) -> schemas.AdminPasswordReset:
    """A one-time link token the admin sends to the account's own address. Shown once, and never logged."""
    down = _down(request)
    user = schemas.AdminUser(**await down.call("identity", "GET", f"/internal/admin/users/{user_id}"))
    link = await down.call("identity", "POST", f"/internal/admin/users/{user_id}/password-reset")
    await _audit(request, principal, "user.password_reset_link", "user", user_id, body.reason, user.workspace_id,
                 {"email": user.email, "role": user.role})
    response.headers["cache-control"] = "no-store"
    return schemas.AdminPasswordReset(user=user, token=link["token"], expires_at=link["expires_at"])


# ---- workspaces and plan limits ------------------------------------------------------------------


@public.get("/workspaces", response_model=schemas.AdminWorkspacePage, operation_id="admin_workspaces")
async def workspaces(
    request: Request,
    q: str = Query("", max_length=120),
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminWorkspacePage:
    """Organisations with their plan figures, newest first."""
    down = _down(request)
    path = f"/internal/admin/workspaces{_qs(q=q, cursor=cursor, page=page, limit=limit)}"
    found = await down.call("identity", "GET", path)
    rows = found["items"]
    if not rows:
        return schemas.AdminWorkspacePage.whole([])
    try:
        summary = {
            s["workspace_id"]: s
            for s in (await down.call(
                "plan", "POST", "/internal/workspaces/summary", {"workspace_ids": [r["id"] for r in rows]}
            ))["items"]
        }
    except Problem:
        summary = {}  # the list still shows without the plan figures
    return schemas.AdminWorkspacePage(
        items=[
            schemas.AdminWorkspaceRow(**r, **{k: v for k, v in summary.get(r["id"], {}).items() if k != "workspace_id"})
            for r in rows
        ],
        **{k: found.get(k) for k in ("next_cursor", "page", "total")},
    )


@public.get("/workspaces/{workspace_id}", response_model=schemas.AdminWorkspaceDetail, operation_id="admin_workspace")
async def workspace(
    workspace_id: uuid.UUID, request: Request, principal: Principal = Admin
) -> schemas.AdminWorkspaceDetail:
    down = _down(request)
    ws, members, plan, listings = await asyncio.gather(
        down.call("identity", "GET", f"/internal/admin/workspaces/{workspace_id}"),
        down.call("identity", "GET", f"/internal/admin/workspaces/{workspace_id}/members"),
        down.call("plan", "GET", f"/internal/workspaces/{workspace_id}/plan"),
        down.call("listing", "GET", f"/internal/admin/listings?workspace_id={workspace_id}&limit=200"),
    )
    row = schemas.AdminWorkspaceRow(
        **ws,
        listings_used=plan["listings_used"],
        listings_quota=plan["listings_quota"],
        applicant_cap=plan["applicant_cap"],
        ai_spent_today_inr=plan["budget"]["workspace_spent_inr"],
    )
    return schemas.AdminWorkspaceDetail(workspace=row, members=members["items"], plan=plan, listings=listings["items"])


async def _workspace_exists(request: Request, workspace_id: uuid.UUID) -> None:
    await _down(request).call("identity", "GET", f"/internal/admin/workspaces/{workspace_id}")


@public.post("/workspaces/{workspace_id}/grants", response_model=schemas.AdminGrant, operation_id="admin_add_grant")
async def add_grant(
    workspace_id: uuid.UUID, body: schemas.AdminAddGrant, request: Request, principal: Principal = Admin
) -> schemas.AdminGrant:
    """Add listings to a workspace's quota, as a new grant in its history."""
    await _workspace_exists(request, workspace_id)
    grant = await _down(request).call(
        "plan",
        "POST",
        "/internal/grants",
        {
            "workspace_id": str(workspace_id),
            "listings": body.listings,
            "actor_id": str(principal.user_id),
            "reason": body.reason,
        },
    )
    await _audit(
        request,
        principal,
        "plan.listings_granted",
        "workspace",
        workspace_id,
        body.reason,
        workspace_id,
        {"listings": body.listings, "grant_id": grant["id"]},
    )
    return schemas.AdminGrant(**grant)


@public.post("/workspaces/{workspace_id}/applicant-cap", status_code=204, operation_id="admin_set_applicant_cap")
async def set_applicant_cap(
    workspace_id: uuid.UUID, body: schemas.AdminSetCap, request: Request, principal: Principal = Admin
) -> None:
    """Set the applicant cap for each of the workspace's listings."""
    await _workspace_exists(request, workspace_id)
    await _down(request).call(
        "plan",
        "POST",
        "/internal/applicant-caps",
        {
            "workspace_id": str(workspace_id),
            "applicant_cap": body.applicant_cap,
            "actor_id": str(principal.user_id),
            "reason": body.reason,
        },
    )
    await _audit(
        request,
        principal,
        "plan.applicant_cap_set",
        "workspace",
        workspace_id,
        body.reason,
        workspace_id,
        {"applicant_cap": body.applicant_cap},
    )


@public.post("/workspaces/{workspace_id}/ai-budget", status_code=204, operation_id="admin_set_workspace_budget")
async def set_workspace_budget(
    workspace_id: uuid.UUID, body: schemas.AdminSetBudget, request: Request, principal: Principal = Admin
) -> None:
    await _workspace_exists(request, workspace_id)
    await _down(request).call(
        "plan",
        "POST",
        "/internal/budgets",
        {
            "workspace_id": str(workspace_id),
            "limit_inr": body.limit_inr,
            "actor_id": str(principal.user_id),
            "reason": body.reason,
        },
    )
    await _audit(
        request,
        principal,
        "plan.ai_budget_set",
        "workspace",
        workspace_id,
        body.reason,
        workspace_id,
        {"limit_inr": body.limit_inr},
    )


@public.post("/ai-budget", status_code=204, operation_id="admin_set_platform_budget")
async def set_platform_budget(body: schemas.AdminSetBudget, request: Request, principal: Principal = Admin) -> None:
    """The daily AI budget for the whole platform."""
    await _down(request).call(
        "plan",
        "POST",
        "/internal/budgets",
        {"limit_inr": body.limit_inr, "actor_id": str(principal.user_id), "reason": body.reason},
    )
    await _audit(
        request,
        principal,
        "plan.ai_budget_set",
        "platform",
        "platform",
        body.reason,
        detail={"limit_inr": body.limit_inr},
    )


@public.get("/ai-usage", response_model=schemas.AdminAiUsage, operation_id="admin_ai_usage")
async def ai_usage(
    request: Request,
    days: int = Query(14, ge=1, le=90),
    workspace_id: uuid.UUID | None = None,
    principal: Principal = Admin,
) -> schemas.AdminAiUsage:
    return await _down(request).call("plan", "GET", f"/internal/ai-usage{_qs(days=days, workspace_id=workspace_id)}")


@public.get("/ai-cost", response_model=schemas.AdminAiCost, operation_id="admin_ai_cost")
async def ai_cost(
    request: Request,
    days: int = Query(30, ge=1, le=365),
    workspace_id: uuid.UUID | None = None,
    principal: Principal = Admin,
) -> schemas.AdminAiCost:
    """AI cost (priced as the budgets are) and voice minutes per listing and per candidate, from analytics."""
    path = f"/internal/ai-cost{_qs(days=days, workspace_id=workspace_id)}"
    return await _down(request).call("analytics", "GET", path)


# ---- moderation ----------------------------------------------------------------------------------


@public.get("/listings", response_model=schemas.AdminListingPage, operation_id="admin_listings")
async def listings(
    request: Request,
    q: str = Query("", max_length=100),
    hidden: bool | None = None,
    ids: Ids = None,
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminListingPage:
    """Published and closed listings, newest first. `ids` asks for those alone, drafts included, in one page."""
    path = f"/internal/admin/listings{_qs(q=q, hidden=hidden, ids=ids, cursor=cursor, page=page, limit=limit)}"
    return await _down(request).call("listing", "GET", path)


async def _moderate(
    request: Request, principal: Principal, listing_id: uuid.UUID, action: str, reason: str
) -> schemas.AdminListing:
    out = schemas.AdminListing(
        **await _down(request).call(
            "listing",
            "POST",
            f"/internal/admin/listings/{listing_id}/moderation",
            {"action": action, "reason": reason, "actor_id": str(principal.user_id)},
        )
    )
    async with _db(request).transaction(principal.claims()) as tx:
        await audit.add_moderation(
            tx,
            listing_id=listing_id,
            workspace_id=out.workspace_id,
            action=action,
            reason=reason,
            actor_id=principal.user_id,
        )
    await _audit(
        request,
        principal,
        f"listing.{'hidden' if action == 'hide' else 'restored'}",
        "listing",
        listing_id,
        reason,
        out.workspace_id,
        {"title": out.title, "company": out.company},
    )
    return out


@public.post("/listings/{listing_id}/hide", response_model=schemas.AdminListing, operation_id="admin_hide_listing")
async def hide(
    listing_id: uuid.UUID, body: schemas.AdminWithReason, request: Request, principal: Principal = Admin
) -> schemas.AdminListing:
    """Take a listing off the job board: it stops taking applications and the manager is told why."""
    return await _moderate(request, principal, listing_id, "hide", body.reason)


@public.post(
    "/listings/{listing_id}/restore", response_model=schemas.AdminListing, operation_id="admin_restore_listing"
)
async def restore(
    listing_id: uuid.UUID, body: schemas.AdminWithReason, request: Request, principal: Principal = Admin
) -> schemas.AdminListing:
    return await _moderate(request, principal, listing_id, "restore", body.reason)


# ---- jobs ----------------------------------------------------------------------------------------


async def _service_jobs(request: Request, service: str) -> schemas.AdminServiceJobs:
    try:
        data = await _down(request).call(service, "GET", "/internal/jobs")
    except Problem:
        return schemas.AdminServiceJobs(service=service, reachable=False)
    return schemas.AdminServiceJobs(reachable=True, **data)


async def _jobs(request: Request) -> list[schemas.AdminServiceJobs]:
    names = [*request.app.state.settings.job_service_urls, "admin"]
    out = []
    for name, result in zip(
        names, await asyncio.gather(*(_service_jobs(request, n) for n in names[:-1]), _own_jobs(request)), strict=True
    ):
        out.append(result if result.service == name else result.model_copy(update={"service": name}))
    return out


async def _own_jobs(request: Request) -> schemas.AdminServiceJobs:
    from hirevine_events.jobs import view

    v = await view(_db(request), "admin")
    return schemas.AdminServiceJobs(reachable=True, **v.model_dump())


@public.get("/jobs", response_model=schemas.AdminJobs, operation_id="admin_jobs")
async def jobs(request: Request, principal: Principal = Admin) -> schemas.AdminJobs:
    """Background work that failed after its retries, and events waiting to be sent, per service."""
    return schemas.AdminJobs.whole(await _jobs(request))


@public.get("/jobs/{service}/failures", response_model=schemas.AdminFailurePage, operation_id="admin_job_failures")
async def job_failures(
    service: str,
    request: Request,
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminFailurePage:
    """One service's jobs that failed after their retries, newest first."""
    if service == "admin":
        from hirevine_events.jobs import failures

        own = await failures(_db(request), cursor=cursor, limit=limit, page=page)
        return schemas.AdminFailurePage(**own.model_dump())
    path = f"/internal/jobs/failures{_qs(limit=limit, cursor=cursor, page=page)}"
    return schemas.AdminFailurePage(**await _down(request).call(service, "GET", path))


@public.post(
    "/jobs/{service}/{failure_id}/retry", response_model=schemas.AdminRetryResult, operation_id="admin_retry_job"
)
async def retry(
    service: str, failure_id: uuid.UUID, request: Request, principal: Principal = Admin
) -> schemas.AdminRetryResult:
    if service == "admin":
        from hirevine_events.jobs import retry as retry_own

        out = schemas.AdminRetryResult(**(await retry_own(request.app.state.bus, failure_id)).model_dump())
    else:
        out = schemas.AdminRetryResult(
            **await _down(request).call(service, "POST", f"/internal/jobs/{failure_id}/retry")
        )
    await _audit(
        request,
        principal,
        "job.retried",
        "job",
        failure_id,
        "Retried from the Jobs page",
        detail={"service": service, "status": out.status},
    )
    return out


# ---- audit log -----------------------------------------------------------------------------------


@public.get("/audit", response_model=schemas.AdminAuditPage, operation_id="admin_audit")
async def audit_log(
    request: Request,
    action: str | None = None,
    target_id: str | None = None,
    workspace_id: uuid.UUID | None = None,
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminAuditPage:
    """What admins, organisations' own admins and the system did, newest first. Nothing here can change an entry."""
    async with _db(request).transaction(principal.claims()) as tx:
        rows, rest = await turn(
            lambda n, o: audit.page(tx, action=action, target_id=target_id, workspace_id=workspace_id,
                                    before=decode(cursor), limit=n, offset=o),
            page, limit, "at")
    return schemas.AdminAuditPage(items=await _entries(request, rows), **rest)
