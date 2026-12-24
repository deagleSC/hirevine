"""Invite links: a single-use grant of listings for one email address. An admin creates the link and sends it; the
person signs up (or in) with that address and redeems it. Every function runs inside the caller's (system)
transaction."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.domain import plan

_STATUS = ("case when redeemed_at is not null then 'redeemed' when revoked_at is not null then 'revoked' "
           "when expires_at <= now() then 'expired' else 'open' end as status")


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


async def create(tx: Tx, *, email: str, listings: int, expires_in_days: int, actor_id: uuid.UUID,
                 reason: str) -> tuple[dict[str, Any], str]:
    """The invite and its code. The code is returned here only: the table keeps its hash."""
    code = secrets.token_urlsafe(32)
    row = await tx.fetch_one(
        "insert into invite_links (email, listings, code_hash, reason, created_by, expires_at) "
        "values (:e, :n, :h, :r, :a, now() + make_interval(days => :d)) "
        f"returning *, {_STATUS}",
        {"e": email, "n": listings, "h": _hash(code), "r": reason, "a": actor_id, "d": expires_in_days})
    assert row is not None
    return row, code


async def recent(tx: Tx, limit: int) -> list[dict[str, Any]]:
    return await tx.fetch_all(f"select *, {_STATUS} from invite_links order by created_at desc limit :n", {"n": limit})


async def revoke(tx: Tx, invite_id: uuid.UUID) -> dict[str, Any]:
    row = await tx.fetch_one("update invite_links set revoked_at = now() where id = :id and redeemed_at is null "
                             f"and revoked_at is null returning *, {_STATUS}", {"id": invite_id})
    if row:
        return row
    row = await tx.fetch_one("select redeemed_at from invite_links where id = :id", {"id": invite_id})
    if row is None:
        raise Problem(404, "not_found", "No such invite")
    if row["redeemed_at"]:
        raise Problem(409, "invite_used", "This invite has been used, so it can't be cancelled")
    raise Problem(409, "invite_revoked", "This invite is already cancelled")


async def open_invite(tx: Tx, code: str) -> dict[str, Any]:
    """The invite behind a code, locked, or the reason it can't be used."""
    row = await tx.fetch_one(f"select *, {_STATUS} from invite_links where code_hash = :h for update",
                             {"h": _hash(code)})
    if row is None:
        raise Problem(404, "invite_not_found", "This invite link isn't right",
                      detail="Part of it may be missing. Open the whole link from the message you got.")
    if row["status"] == "redeemed":
        raise Problem(409, "invite_used", "This invite has already been used", detail="An invite works once.")
    if row["status"] == "revoked":
        raise Problem(410, "invite_revoked", "This invite was cancelled")
    if row["status"] == "expired":
        raise Problem(410, "invite_expired", "This invite has expired")
    return row


async def redeem(tx: Tx, bus: EventBus, *, code: str, email: str, user_id: uuid.UUID,
                 workspace_id: uuid.UUID) -> dict[str, Any]:
    """Add the invite's listings to the workspace. The row stays locked until the grant commits, so two attempts
    at once grant once."""
    invite = await open_invite(tx, code)
    if invite["email"] != email.strip().lower():
        raise Problem(403, "invite_other_email", "This invite is for another email address",
                      detail=f"Sign in or sign up as {invite['email']} to use it.")
    grant = await plan.add_grant(tx, bus, workspace_id, invite["listings"], invite["created_by"], "Invite link",
                                 source="invite_link")
    await tx.execute("update invite_links set redeemed_at = now(), redeemed_by = :u, workspace_id = :w, "
                     "grant_id = :g where id = :id",
                     {"u": user_id, "w": workspace_id, "g": grant["id"], "id": invite["id"]})
    return grant


async def erase_user(tx: Tx, user_id: uuid.UUID) -> None:
    """Forget who used an invite. The grant stays: it belongs to the workspace."""
    await tx.execute("delete from invite_links where redeemed_by = :u", {"u": user_id})
