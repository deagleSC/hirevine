"""Enquiries from hiring teams who want to use Hirevine. `/v1/enquiries` takes the form on the public site;
`/v1/admin/enquiries` is where admins follow them up, up to inviting the organisation (`invites.py`)."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, PageLimit, PageNumber, decode, turn
from hirevine_core.ratelimit import Limit, hit

from app.api import schemas
from app.api.routes import Admin, _client_ip, _db, _email
from app.repo import audit, enquiries

public = APIRouter(prefix="/v1/enquiries", tags=["enquiries"])
desk = APIRouter(prefix="/v1/admin/enquiries", tags=["admin"])

TOO_MANY = "Too many enquiries in a short period. Please allow us time to respond, then try again."
# Generous, because an office, or a proxy in front of us, can look like one address.
PER_IP = Limit(20, timedelta(hours=1), TOO_MANY)
PER_EMAIL = Limit(5, timedelta(days=1), TOO_MANY)


def missing() -> Problem:
    return Problem(404, "not_found", "We cannot find that enquiry")


@public.post("", status_code=204, operation_id="enquiry_create")
async def create(body: schemas.NewEnquiry, request: Request) -> None:
    """A hiring team asks to come on board. No account needed, and what they typed isn't checked."""
    await hit(_db(request), f"enquiry-ip:{_client_ip(request)}", PER_IP)
    await hit(_db(request), f"enquiry-email:{body.email.lower()}", PER_EMAIL)
    async with _db(request).transaction() as tx:
        await enquiries.create(tx, **body.model_dump())


def _row(row: dict[str, Any]) -> dict[str, Any]:
    return {k: row[k] for k in schemas.AdminEnquiry.model_fields}


async def _detail(request: Request, principal: Principal, enquiry_id: uuid.UUID) -> schemas.AdminEnquiryDetail:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await enquiries.get(tx, enquiry_id)
        if row is None:
            raise missing()
        notes = await enquiries.notes(tx, enquiry_id)
    names = {a: await _email(request, a) for a in {n["author_id"] for n in notes}}
    return schemas.AdminEnquiryDetail(**_row(row), notes=[
        schemas.AdminEnquiryNote(id=n["id"], author_email=names[n["author_id"]], body=n["body"],
                                 created_at=n["created_at"]) for n in notes])


@desk.get("/summary", response_model=schemas.AdminEnquirySummary, operation_id="admin_enquiries_summary")
async def summary(request: Request, principal: Principal = Admin) -> schemas.AdminEnquirySummary:
    """How many nobody has followed up, for the count beside Enquiries in the sidebar."""
    async with _db(request).transaction(principal.claims()) as tx:
        return schemas.AdminEnquirySummary(new=await enquiries.count_new(tx))


@desk.get("", response_model=schemas.AdminEnquiryPage, operation_id="admin_enquiries")
async def enquiry_page(
    request: Request,
    status: schemas.EnquiryStatus | None = None,
    q: str = Query("", max_length=120),
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminEnquiryPage:
    async with _db(request).transaction(principal.claims()) as tx:
        rows, rest = await turn(
            lambda n, o: enquiries.page(tx, status=status, q=q.strip(), before=decode(cursor), limit=n, offset=o),
            page, limit, "created_at")
    return schemas.AdminEnquiryPage(
        items=[schemas.AdminEnquiry(**_row(r)) for r in rows],
        **rest,
    )


@desk.get("/{enquiry_id}", response_model=schemas.AdminEnquiryDetail, operation_id="admin_enquiry")
async def one(enquiry_id: uuid.UUID, request: Request, principal: Principal = Admin) -> schemas.AdminEnquiryDetail:
    return await _detail(request, principal, enquiry_id)


async def _act(request: Request, principal: Principal, enquiry_id: uuid.UUID, action: str, *,
               status: str | None = None, note: str | None = None) -> schemas.AdminEnquiryDetail:
    """One admin action and its audit entry, together. The entry never says what a note or a visitor wrote."""
    email = await _email(request, principal.user_id)
    async with _db(request).transaction(principal.claims()) as tx:
        if await enquiries.get(tx, enquiry_id, lock=True) is None:
            raise missing()
        if status:
            await enquiries.set_status(tx, enquiry_id, status)
        if note:
            await enquiries.add_note(tx, enquiry_id, principal.user_id, note)
        await audit.write(tx, actor_kind="admin", actor_id=principal.user_id, actor_email=email, action=action,
                          target_type="enquiry", target_id=enquiry_id, detail={"status": status} if status else None)
    return await _detail(request, principal, enquiry_id)


@desk.post("/{enquiry_id}/status", response_model=schemas.AdminEnquiryDetail, operation_id="admin_enquiry_status")
async def set_status(enquiry_id: uuid.UUID, body: schemas.AdminEnquirySetStatus, request: Request,
                     principal: Principal = Admin) -> schemas.AdminEnquiryDetail:
    """Say where it stands. "Invited" is set by making the invite, not here."""
    return await _act(request, principal, enquiry_id, "enquiry.status_changed", status=body.status)


@desk.post("/{enquiry_id}/notes", response_model=schemas.AdminEnquiryDetail, operation_id="admin_enquiry_note")
async def note(enquiry_id: uuid.UUID, body: schemas.SupportMessageBody, request: Request,
               principal: Principal = Admin) -> schemas.AdminEnquiryDetail:
    return await _act(request, principal, enquiry_id, "enquiry.note_added", note=body.message)
