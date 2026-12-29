"""Contact support. `/v1/support` is for the people asking: signed-in managers and candidates, and anyone on the
public site. `/v1/admin/support` is the admin app's inbox.

It lives in the admin service because the inbox, the audit log and the conversation change together, in one
transaction. A reply to someone signed in reaches them as an in-app notification; a visitor left an email address,
so an admin writes to them by email and records here what they sent.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any, Literal

from fastapi import APIRouter, Query, Request

from hirevine_core.auth import Principal, require_role
from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, PageLimit, PageNumber, decode, turn
from hirevine_core.ratelimit import Limit, hit

from app.api import schemas
from app.api.routes import Admin, _client_ip, _db, _down, _email, _qs
from app.repo import audit, support

public = APIRouter(prefix="/v1/support", tags=["support"])
inbox = APIRouter(prefix="/v1/admin/support", tags=["admin"])
Requester = require_role("manager", "candidate")

HOUR, DAY = timedelta(hours=1), timedelta(days=1)
TOO_MANY = "Too many messages in a short period. Please allow us time to respond, then try again."
NEW_REQUESTS = Limit(10, HOUR, TOO_MANY)
FOLLOW_UPS = Limit(30, HOUR, TOO_MANY)
# Generous, because an office, or a proxy in front of us, can look like one address.
PUBLIC_PER_IP = Limit(20, HOUR, TOO_MANY)
PUBLIC_PER_EMAIL = Limit(5, DAY, TOO_MANY)


def _reference(row: dict[str, Any]) -> str:
    return f"HV-{row['number']}"


async def _tell_admins(request: Request, tx: Tx, row: dict[str, Any]) -> None:
    """An open inbox or conversation in the admin app shows the message without waiting for its next poll."""
    bus = request.app.state.bus
    await bus.publish(tx, bus.event("support.received", subject=row["id"], workspace_id=row["workspace_id"],
                                    data={"request_id": str(row["id"])}))


def _missing() -> Problem:
    return Problem(404, "not_found", "We cannot find that request")


# ---- the people asking ---------------------------------------------------------------------------


def _mine(row: dict[str, Any], messages: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    out = {k: row[k] for k in ("id", "topic", "status", "created_at", "updated_at")}
    out |= {"reference": _reference(row), "preview": row.get("preview") or ""}
    if messages is not None:
        out["messages"] = [{"id": m["id"], "sender": "support" if m["author_kind"] == "admin" else "you",
                            "body": m["body"], "created_at": m["created_at"]} for m in messages]
    return out


async def _my_request(request: Request, principal: Principal, request_id: uuid.UUID) -> schemas.SupportRequestDetail:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await support.get(tx, request_id)
        if row is None:
            raise _missing()
        return schemas.SupportRequestDetail(**_mine(row, await support.messages(tx, request_id)))


@public.post("/contact", response_model=schemas.SupportContactReceipt, status_code=201,
             operation_id="support_contact")
async def contact(body: schemas.SupportContact, request: Request) -> schemas.SupportContactReceipt:
    """A message from the public site, without an account. The name and email are what the visitor typed."""
    await hit(_db(request), f"support-ip:{_client_ip(request)}", PUBLIC_PER_IP)
    await hit(_db(request), f"support-email:{body.email.lower()}", PUBLIC_PER_EMAIL)
    async with _db(request).transaction() as tx:
        row = await support.create(tx, source="public", topic=body.topic, message=body.message, name=body.name,
                                   email=body.email)
        await _tell_admins(request, tx, row)
    return schemas.SupportContactReceipt(reference=_reference(row))


@public.post("/requests", response_model=schemas.SupportRequestDetail, status_code=201,
             operation_id="support_create_request")
async def create_request(body: schemas.SupportNewRequest, request: Request,
                         principal: Principal = Requester) -> schemas.SupportRequestDetail:
    await hit(_db(request), f"support-new:{principal.user_id}", NEW_REQUESTS)
    try:
        user = await _down(request).call("identity", "GET", f"/internal/admin/users/{principal.user_id}")
    except Problem:
        user = {}  # better a request without a name than a lost one: the inbox looks the account up again
    async with _db(request).transaction(principal.claims()) as tx:
        row = await support.create(tx, source=principal.role, topic=body.topic, message=body.message,
                                   name=user.get("display_name", ""), email=user.get("email", ""),
                                   user_id=principal.user_id, workspace_id=principal.workspace_id)
        await _tell_admins(request, tx, row)
    return await _my_request(request, principal, row["id"])


@public.get("/requests", response_model=schemas.SupportRequestPage, operation_id="support_requests")
async def my_requests(request: Request, cursor: str | None = None, page: PageNumber | None = None,
                      limit: PageLimit = DEFAULT_LIMIT,
                      principal: Principal = Requester) -> schemas.SupportRequestPage:
    """The person's own requests, latest activity first."""
    async with _db(request).transaction(principal.claims()) as tx:
        rows, rest = await turn(lambda n, o: support.mine(tx, principal.user_id, decode(cursor), n, o),
                                page, limit, "updated_at")
    return schemas.SupportRequestPage(items=[schemas.SupportRequest(**_mine(r)) for r in rows], **rest)


@public.get("/requests/{request_id}", response_model=schemas.SupportRequestDetail, operation_id="support_request")
async def my_request(request_id: uuid.UUID, request: Request,
                     principal: Principal = Requester) -> schemas.SupportRequestDetail:
    return await _my_request(request, principal, request_id)


@public.post("/requests/{request_id}/messages", response_model=schemas.SupportRequestDetail,
             operation_id="support_add_message")
async def add_message(request_id: uuid.UUID, body: schemas.SupportMessageBody, request: Request,
                      principal: Principal = Requester) -> schemas.SupportRequestDetail:
    """Write again on a request. An answered or resolved one opens again."""
    await hit(_db(request), f"support-message:{principal.user_id}", FOLLOW_UPS)
    async with _db(request).transaction(principal.claims()) as tx:
        row = await support.get(tx, request_id, lock=True)
        if row is None:
            raise _missing()
        await support.add_message(tx, request_id, author_kind="requester", author_id=principal.user_id,
                                  body=body.message)
        await support.set_status(tx, request_id, "open")
        await _tell_admins(request, tx, row)
    return await _my_request(request, principal, request_id)


# ---- the admin inbox -----------------------------------------------------------------------------


def _row(row: dict[str, Any]) -> dict[str, Any]:
    keys = ("id", "source", "topic", "status", "user_id", "workspace_id", "name", "email", "created_at",
            "updated_at", "waiting_since")
    return {k: row[k] for k in keys} | {"reference": _reference(row), "preview": row["preview"] or ""}


async def _account(request: Request, row: dict[str, Any]) -> schemas.AdminUser | None:
    """The account behind a request as it is now. For a visitor: the account with the address they typed, which
    doesn't prove it's theirs. Best effort: the conversation shows without it."""
    try:
        if row["user_id"]:
            user = await _down(request).call("identity", "GET", f"/internal/admin/users/{row['user_id']}")
            return schemas.AdminUser(**user)
        found = await _down(request).call("identity", "GET", f"/internal/admin/users{_qs(q=row['email'])}")
    except Problem:
        return None
    return next((schemas.AdminUser(**u) for u in found["items"] if u["email"].lower() == row["email"].lower()), None)


async def _detail(request: Request, principal: Principal, request_id: uuid.UUID) -> schemas.AdminSupportDetail:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await support.get(tx, request_id)
        if row is None:
            raise _missing()
        messages = await support.messages(tx, request_id)
    names = {a: await _email(request, a) for a in {m["author_id"] for m in messages if m["author_kind"] == "admin"}}
    return schemas.AdminSupportDetail(
        request=schemas.AdminSupportRequest(**_row(row)),
        messages=[schemas.AdminSupportMessage(
            id=m["id"], author_kind=m["author_kind"], author_email=names.get(m["author_id"]), kind=m["kind"],
            body=m["body"], created_at=m["created_at"]) for m in messages],
        account=await _account(request, row),
    )


@inbox.get("/summary", response_model=schemas.AdminSupportSummary, operation_id="admin_support_summary")
async def summary(request: Request, principal: Principal = Admin) -> schemas.AdminSupportSummary:
    """How many requests wait on Hirevine, for the count beside Support in the sidebar."""
    async with _db(request).transaction(principal.claims()) as tx:
        return schemas.AdminSupportSummary(open=await support.count_open(tx))


@inbox.get("/requests", response_model=schemas.AdminSupportPage, operation_id="admin_support_requests")
async def requests(
    request: Request,
    status: schemas.SupportStatus | None = None,
    source: schemas.SupportSource | None = None,
    topic: schemas.SupportTopic | None = None,
    q: str = Query("", max_length=120),
    cursor: str | None = None,
    page: PageNumber | None = None,
    limit: PageLimit = DEFAULT_LIMIT,
    principal: Principal = Admin,
) -> schemas.AdminSupportPage:
    async with _db(request).transaction(principal.claims()) as tx:
        rows, rest = await turn(
            lambda n, o: support.page(tx, status=status, source=source, topic=topic, q=q.strip(), after=decode(cursor),
                                      limit=n, offset=o),
            page, limit, "sort_at")
    return schemas.AdminSupportPage(
        items=[schemas.AdminSupportRequest(**_row(r)) for r in rows],
        **rest,
    )


@inbox.get("/requests/{request_id}", response_model=schemas.AdminSupportDetail, operation_id="admin_support_request")
async def one(request_id: uuid.UUID, request: Request, principal: Principal = Admin) -> schemas.AdminSupportDetail:
    return await _detail(request, principal, request_id)


async def _act(
    request: Request,
    principal: Principal,
    request_id: uuid.UUID,
    action: str,
    *,
    message: str | None = None,
    kind: Literal["message", "note"] = "message",
    status: str | None = None,
    detail: dict[str, Any] | None = None,
) -> schemas.AdminSupportDetail:
    """One admin action: the message, the new status, the audit entry and the event commit together. The audit
    entry says what was done, never what was written, because it outlives the conversation."""
    email = await _email(request, principal.user_id)
    async with _db(request).transaction(principal.claims()) as tx:
        row = await support.get(tx, request_id, lock=True)
        if row is None:
            raise _missing()
        if message is not None:
            await support.add_message(tx, request_id, author_kind="admin", author_id=principal.user_id, body=message,
                                      kind=kind)
        if status:
            await support.set_status(tx, request_id, status)
        await audit.write(tx, actor_kind="admin", actor_id=principal.user_id, actor_email=email, action=action,
                          target_type="support_request", target_id=request_id, workspace_id=row["workspace_id"],
                          detail={"reference": _reference(row), **(detail or {})})
        if message is not None and kind == "message" and row["user_id"]:
            bus = request.app.state.bus
            await bus.publish(tx, bus.event("support.replied", subject=request_id, workspace_id=row["workspace_id"],
                                            data={"request_id": str(request_id), "user_id": str(row["user_id"])}))
    return await _detail(request, principal, request_id)


@inbox.post("/requests/{request_id}/reply", response_model=schemas.AdminSupportDetail,
            operation_id="admin_support_reply")
async def reply(request_id: uuid.UUID, body: schemas.AdminSupportReply, request: Request,
                principal: Principal = Admin) -> schemas.AdminSupportDetail:
    """Answer a request. Someone signed in is notified; for a visitor this records an email already sent."""
    return await _act(request, principal, request_id, "support.replied", message=body.message,
                      status="resolved" if body.resolve else "answered", detail={"resolved": body.resolve})


@inbox.post("/requests/{request_id}/notes", response_model=schemas.AdminSupportDetail,
            operation_id="admin_support_note")
async def note(request_id: uuid.UUID, body: schemas.SupportMessageBody, request: Request,
               principal: Principal = Admin) -> schemas.AdminSupportDetail:
    """A note for other admins. The person never sees it, and the status stays as it is."""
    return await _act(request, principal, request_id, "support.note_added", message=body.message, kind="note")


@inbox.post("/requests/{request_id}/status", response_model=schemas.AdminSupportDetail,
            operation_id="admin_support_status")
async def set_status(request_id: uuid.UUID, body: schemas.AdminSupportSetStatus, request: Request,
                     principal: Principal = Admin) -> schemas.AdminSupportDetail:
    """Resolve a request without a reply, or open it again."""
    action = "support.resolved" if body.status == "resolved" else "support.reopened"
    return await _act(request, principal, request_id, action, status=body.status)
