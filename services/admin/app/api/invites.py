"""Admin invite links. `/v1/admin/invites` is where admins make and cancel them; `/v1/invites` is for the person who
got one. The plan service owns the links and the grants. This service joins them to accounts, because it already
calls both identity (whose address is this?) and plan.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Request, Response

from hirevine_core.auth import Principal, require_role
from hirevine_core.errors import Problem

from app.api import schemas
from app.api.routes import Admin, _audit, _down, _qs

public = APIRouter(prefix="/v1/invites", tags=["invites"])
desk = APIRouter(prefix="/v1/admin/invites", tags=["admin"])


@public.post("/check", response_model=schemas.InviteOffer, operation_id="invite_check")
async def check(body: schemas.InviteCode, request: Request) -> schemas.InviteOffer:
    """What an invite link gives and to which address, or why it can't be used."""
    return await _down(request).call("plan", "POST", "/internal/invites/check", {"code": body.code})


@public.post("/redeem", response_model=schemas.InviteRedeemed, operation_id="invite_redeem")
async def redeem(body: schemas.InviteCode, request: Request,
                 principal: Principal = require_role("manager")) -> schemas.InviteRedeemed:
    """Add the invite's listings to your workspace. Works once, for the address it was made for."""
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    down = _down(request)
    user = await down.call("identity", "GET", f"/internal/admin/users/{principal.user_id}")
    return await down.call("plan", "POST", "/internal/invites/redeem", {
        "code": body.code, "email": user["email"], "user_id": str(principal.user_id),
        "workspace_id": str(principal.workspace_id)})


@desk.get("", response_model=list[schemas.AdminInvite], operation_id="admin_invites")
async def invites(request: Request, principal: Principal = Admin) -> list[schemas.AdminInvite]:
    """The latest 200 invites, newest first."""
    return await _down(request).call("plan", "GET", "/internal/invites")


@desk.post("", response_model=schemas.AdminNewInvite, status_code=201, operation_id="admin_create_invite")
async def create(body: schemas.AdminCreateInvite, request: Request, response: Response,
                 principal: Principal = Admin) -> schemas.AdminNewInvite:
    """A single-use link for one address. Its code is returned once, and never logged."""
    down = _down(request)
    email = body.email.strip().lower()
    accounts = await down.call("identity", "GET", f"/internal/admin/users{_qs(q=email, limit=200)}")
    if any(a["email"].lower() == email and a["role"] != "manager" for a in accounts):
        raise Problem(409, "not_a_manager", "This address belongs to an account that can't post listings",
                      detail="Ask them for another address to use for hiring.")
    out = await down.call("plan", "POST", "/internal/invites", {
        "email": email, "listings": body.listings, "expires_in_days": body.expires_in_days,
        "actor_id": str(principal.user_id), "reason": body.reason})
    await _audit(request, principal, "invite.created", "invite", out["invite"]["id"], body.reason,
                 detail={"email": email, "listings": body.listings})
    response.headers["cache-control"] = "no-store"
    return schemas.AdminNewInvite(**out)


@desk.post("/{invite_id}/cancel", response_model=schemas.AdminInvite, operation_id="admin_cancel_invite")
async def cancel(invite_id: uuid.UUID, body: schemas.AdminWithReason, request: Request,
                 principal: Principal = Admin) -> schemas.AdminInvite:
    out = await _down(request).call("plan", "POST", f"/internal/invites/{invite_id}/revoke")
    await _audit(request, principal, "invite.cancelled", "invite", invite_id, body.reason,
                 detail={"email": out["email"], "listings": out["listings"]})
    return schemas.AdminInvite(**out)
