"""An organisation's people. Its admins invite, change roles, remove people and make password links; Hirevine invites
the first admin. Every change publishes `organisation.changed`, which the admin service keeps in the audit log.

Functions run inside the caller's (system) transaction. Who may call them is checked here, against the membership as
it is now and not the access token, so an admin who was made a member loses these at once."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.auth import Principal
from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.domain.tokens import hash_refresh_token, new_refresh_token
from app.repo import accounts, teams

INVITE_DAYS = 14


async def require_admin(tx: Tx, principal: Principal) -> uuid.UUID:
    """The organisation this person is an admin of, locked until the transaction ends."""
    if principal.workspace_id is None:
        raise Problem(403, "forbidden", "Your account cannot do this")
    await teams.lock(tx, principal.workspace_id)
    if await teams.role_of(tx, principal.workspace_id, principal.user_id) != "admin":
        raise Problem(403, "admins_only", "Only an admin of your organisation can do this",
                      detail="Ask one of them to do it, or to make you an admin.")
    return principal.workspace_id


async def publish(tx: Tx, bus: EventBus, action: str, *, workspace_id: uuid.UUID, actor_id: uuid.UUID,
                  target_type: str, target_id: uuid.UUID, role: str | None = None) -> None:
    await bus.publish(tx, bus.event("organisation.changed", subject=target_id, workspace_id=workspace_id, data={
        "action": action, "actor_id": actor_id, "target_type": target_type, "target_id": target_id, "role": role}))


# ---- invites -------------------------------------------------------------------------------------


async def _must_be_free(tx: Tx, email: str) -> None:
    """One address has one account, in one organisation. The answer doesn't say which kind of account it is."""
    user = await accounts.find_user_by_email(tx, email)
    if user and not (user["role"] == "manager" and user["workspace_id"] is None and user["status"] == "active"):
        raise Problem(409, "email_taken", "This address already has a Hirevine account",
                      detail="An address works for one account in one organisation. Ask them for another one.")


async def invite_organisation(tx: Tx, *, name: str, email: str, listings: int, days: int,
                              actor_id: uuid.UUID) -> tuple[dict[str, Any], str]:
    """Hirevine's invite to a new organisation's first admin, and its code, which is returned here only."""
    await _must_be_free(tx, email)
    code, code_hash = new_refresh_token()
    row = await teams.add_invite(tx, email=email, role="admin", organisation_name=name, listings=listings, days=days,
                                 code_hash=code_hash, created_by=actor_id)
    return row, code


async def invite_person(tx: Tx, bus: EventBus, principal: Principal, *, email: str,
                        role: str) -> tuple[dict[str, Any], str]:
    workspace_id = await require_admin(tx, principal)
    await _must_be_free(tx, email)
    code, code_hash = new_refresh_token()
    row = await teams.add_invite(tx, email=email, role=role, workspace_id=workspace_id, days=INVITE_DAYS,
                                 code_hash=code_hash, created_by=principal.user_id)
    await publish(tx, bus, "invited", workspace_id=workspace_id, actor_id=principal.user_id, target_type="invite",
                  target_id=row["id"], role=role)
    return row, code


async def cancel(tx: Tx, row: dict[str, Any] | None) -> dict[str, Any]:
    if row is None:
        raise Problem(404, "not_found", "No such invitation")
    if row["status"] == "accepted":
        raise Problem(409, "invite_used", "This invitation has been used, so it cannot be cancelled")
    if row["status"] == "cancelled":
        raise Problem(409, "invite_cancelled", "This invitation is already cancelled")
    return await teams.cancel_invite(tx, row["id"])


async def cancel_person(tx: Tx, bus: EventBus, principal: Principal, invite_id: uuid.UUID) -> None:
    workspace_id = await require_admin(tx, principal)
    row = await teams.get_invite(tx, invite_id)
    # The invite that started the organisation is Hirevine's, and another organisation's is not theirs to see.
    if row and (row["workspace_id"] != workspace_id or row["organisation_name"] is not None):
        row = None
    row = await cancel(tx, row)
    await publish(tx, bus, "invite_cancelled", workspace_id=workspace_id, actor_id=principal.user_id,
                  target_type="invite", target_id=invite_id, role=row["role"])


async def open_invite(tx: Tx, code: str, *, lock: bool = False) -> dict[str, Any]:
    """The invite behind a link's code, or the reason it can't be used."""
    row = await teams.find_invite(tx, hash_refresh_token(code), lock=lock)
    if row is None:
        raise Problem(404, "invite_not_found", "This invitation link is not valid",
                      detail="Part of it may be missing. Open the whole link from the message you got.")
    if row["status"] == "accepted":
        raise Problem(409, "invite_used", "This invitation has already been used",
                      detail="Each invitation can be used once. If you have already used it, sign in instead.")
    if row["status"] == "cancelled":
        raise Problem(410, "invite_cancelled", "This invitation was cancelled",
                      detail="A newer link may have replaced it. Ask the person who sent it.")
    if row["status"] == "expired":
        raise Problem(410, "invite_expired", "This invitation has expired",
                      detail="Ask the person who sent it for a new one.")
    return row


async def accept(tx: Tx, bus: EventBus, *, code: str, email: str, password_hash: str,
                 display_name: str) -> tuple[uuid.UUID, uuid.UUID]:
    """Open the account the invite is for, and with it the organisation if it's new. The invite stays locked until
    this commits, so two attempts at once open one account. Returns the user and the workspace."""
    invite = await open_invite(tx, code, lock=True)
    if invite["email"].lower() != email:
        raise Problem(403, "invite_other_email", "This invitation is for another email address",
                      detail=f"Sign up as {invite['email']} to use it.")
    await _must_be_free(tx, email)
    user = await accounts.find_user_by_email(tx, email)
    if user:  # they left an organisation, and this one takes them on
        user_id = user["id"]
        await accounts.set_password(tx, user_id, password_hash)
        await accounts.set_display_name(tx, user_id, display_name)
    else:
        user_id = await accounts.create_user(tx, email, password_hash, "manager", display_name)
        if user_id is None:
            raise Problem(409, "email_taken", "An account with this email already exists")
    if invite["organisation_name"] is None:
        workspace_id = invite["workspace_id"]
        await teams.add_member(tx, workspace_id, user_id, invite["role"])
    else:
        workspace_id = await create_organisation(tx, bus, user_id, invite["organisation_name"],
                                                 listings=invite["listings"], granted_by=invite["created_by"])
    await teams.accept_invite(tx, invite["id"], user_id, workspace_id)
    await publish(tx, bus, "joined", workspace_id=workspace_id, actor_id=user_id, target_type="user",
                  target_id=user_id, role=invite["role"])
    return user_id, workspace_id


async def create_organisation(tx: Tx, bus: EventBus, admin_id: uuid.UUID, name: str, *, listings: int | None = None,
                              granted_by: uuid.UUID | None = None) -> uuid.UUID:
    workspace_id = await accounts.create_workspace(tx, name)
    await teams.add_member(tx, workspace_id, admin_id, "admin")
    await bus.publish(tx, bus.event("workspace.created", subject=workspace_id, workspace_id=workspace_id, data={
        "workspace_id": workspace_id, "owner_id": admin_id, "listings": listings, "granted_by": granted_by}))
    return workspace_id


# ---- members -------------------------------------------------------------------------------------


async def _colleague(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> dict[str, Any]:
    row = await teams.member(tx, workspace_id, user_id)
    if row is None:
        raise Problem(404, "not_found", "They are not in your organisation")
    return row


async def _keep_an_admin(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> None:
    if not await teams.other_admins(tx, workspace_id, user_id):
        raise Problem(409, "last_admin", "Your organisation needs at least one admin",
                      detail="Make someone else an admin first.")


async def change_role(tx: Tx, bus: EventBus, principal: Principal, user_id: uuid.UUID, role: str) -> None:
    workspace_id = await require_admin(tx, principal)
    person = await _colleague(tx, workspace_id, user_id)
    if person["role"] == role:
        return
    if role != "admin":
        await _keep_an_admin(tx, workspace_id, user_id)
    await teams.set_role(tx, workspace_id, user_id, role)
    await publish(tx, bus, "role_changed", workspace_id=workspace_id, actor_id=principal.user_id, target_type="user",
                  target_id=user_id, role=role)


async def remove(tx: Tx, bus: EventBus, principal: Principal, user_id: uuid.UUID) -> None:
    """They're signed out at once, and an access token they still hold ends within 15 minutes. What they did stays."""
    workspace_id = await require_admin(tx, principal)
    if user_id == principal.user_id:
        raise Problem(409, "own_account", "You cannot remove yourself", detail="Ask another admin to do it.")
    person = await _colleague(tx, workspace_id, user_id)
    if person["role"] == "admin":
        await _keep_an_admin(tx, workspace_id, user_id)
    await teams.remove_member(tx, workspace_id, user_id)
    await publish(tx, bus, "removed", workspace_id=workspace_id, actor_id=principal.user_id, target_type="user",
                  target_id=user_id, role=person["role"])


async def password_link(tx: Tx, bus: EventBus, principal: Principal, user_id: uuid.UUID) -> dict[str, Any]:
    """Checks and records that this admin may make a password link for this colleague."""
    workspace_id = await require_admin(tx, principal)
    person = await _colleague(tx, workspace_id, user_id)
    await publish(tx, bus, "password_link", workspace_id=workspace_id, actor_id=principal.user_id, target_type="user",
                  target_id=user_id)
    return person
