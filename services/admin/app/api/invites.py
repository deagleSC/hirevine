"""Bringing an organisation on: `/v1/admin/invites` makes the link its first admin signs up with, and cancels it.
The identity service owns the invites and opens the accounts; this service keeps who did it and why."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Request, Response

from hirevine_core.auth import Principal
from hirevine_core.pagination import DEFAULT_LIMIT, PageLimit, PageNumber

from app.api import schemas
from app.api.enquiries import missing
from app.api.routes import Admin, _audit, _db, _down, _qs
from app.repo import enquiries

desk = APIRouter(prefix="/v1/admin/invites", tags=["admin"])


@desk.get("", response_model=schemas.AdminInvitePage, operation_id="admin_invites")
async def invites(request: Request, cursor: str | None = None, page: PageNumber | None = None,
                  limit: PageLimit = DEFAULT_LIMIT,
                  principal: Principal = Admin) -> schemas.AdminInvitePage:
    """Newest first."""
    path = f"/internal/admin/invites{_qs(cursor=cursor, page=page, limit=limit)}"
    return await _down(request).call("identity", "GET", path)


@desk.post("", response_model=schemas.AdminNewInvite, status_code=201, operation_id="admin_create_invite")
async def create(body: schemas.AdminCreateInvite, request: Request, response: Response,
                 principal: Principal = Admin) -> schemas.AdminNewInvite:
    """A single-use link for a new organisation's first admin. Its code is returned once, and never logged. Made
    from an enquiry, it marks the enquiry as invited."""
    if body.enquiry_id:
        async with _db(request).transaction(principal.claims()) as tx:
            if await enquiries.get(tx, body.enquiry_id) is None:
                raise missing()
    out = await _down(request).call("identity", "POST", "/internal/admin/invites", {
        "organisation": body.organisation, "email": body.email.strip().lower(), "listings": body.listings,
        "expires_in_days": body.expires_in_days, "actor_id": str(principal.user_id)})
    invite = schemas.AdminInvite(**out["invite"])
    await _audit(request, principal, "invite.created", "invite", invite.id, body.reason,
                 detail={"email": invite.email, "organisation": invite.organisation, "listings": invite.listings}
                 | ({"enquiry_id": str(body.enquiry_id)} if body.enquiry_id else {}))
    if body.enquiry_id:
        async with _db(request).transaction(principal.claims()) as tx:
            await enquiries.set_status(tx, body.enquiry_id, "invited", invite.id)
    response.headers["cache-control"] = "no-store"
    return schemas.AdminNewInvite(invite=invite, code=out["code"])


@desk.post("/{invite_id}/cancel", response_model=schemas.AdminInvite, operation_id="admin_cancel_invite")
async def cancel(invite_id: uuid.UUID, body: schemas.AdminWithReason, request: Request,
                 principal: Principal = Admin) -> schemas.AdminInvite:
    out = schemas.AdminInvite(**await _down(request).call("identity", "POST",
                                                          f"/internal/admin/invites/{invite_id}/cancel"))
    await _audit(request, principal, "invite.cancelled", "invite", invite_id, body.reason,
                 detail={"email": out.email, "organisation": out.organisation})
    return out
