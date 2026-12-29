"""SQL for organisations: a workspace's people and the invites to join or start one."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.pagination import Position

_STATUS = ("case when accepted_at is not null then 'accepted' when revoked_at is not null then 'cancelled' "
           "when expires_at <= now() then 'expired' else 'open' end as status")
_INVITE = ("id, email, role, organisation_name, listings, workspace_id, created_by, created_at, expires_at, "
           f"accepted_at, accepted_by, {_STATUS}")


# ---- members -------------------------------------------------------------------------------------


async def lock(tx: Tx, workspace_id: uuid.UUID) -> None:
    """Changes to one organisation's people happen one at a time, so two of them can't leave it without an admin."""
    await tx.execute("select 1 from workspaces where id = :w for update", {"w": workspace_id})


async def role_of(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> str | None:
    row = await tx.fetch_one("select m.role from workspace_members m join users u on u.id = m.profile_id "
                             "where m.workspace_id = :w and m.profile_id = :u and u.status = 'active'",
                             {"w": workspace_id, "u": user_id})
    return row["role"] if row else None


async def members(tx: Tx, workspace_id: uuid.UUID) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select u.id, u.email, p.display_name, m.role, u.status, m.created_at as joined_at from workspace_members m "
        "join users u on u.id = m.profile_id join profiles p on p.id = m.profile_id where m.workspace_id = :w "
        "order by m.created_at, u.id", {"w": workspace_id})


async def member(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> dict[str, Any] | None:
    return next((m for m in await members(tx, workspace_id) if m["id"] == user_id), None)


async def other_admins(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> int:
    """Admins besides this one who can sign in."""
    row = await tx.fetch_one(
        "select count(*) as n from workspace_members m join users u on u.id = m.profile_id where m.workspace_id = :w "
        "and m.role = 'admin' and u.status = 'active' and m.profile_id <> :u", {"w": workspace_id, "u": user_id})
    return int(row["n"]) if row else 0


async def add_member(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID, role: str) -> None:
    await tx.execute("insert into workspace_members (workspace_id, profile_id, role) values (:w, :u, :r)",
                     {"w": workspace_id, "u": user_id, "r": role})


async def set_role(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID, role: str) -> None:
    await tx.execute("update workspace_members set role = :r where workspace_id = :w and profile_id = :u",
                     {"r": role, "w": workspace_id, "u": user_id})


async def remove_member(tx: Tx, workspace_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Out of the organisation, signed out everywhere, and with no reset link that still works."""
    await tx.execute("delete from workspace_members where workspace_id = :w and profile_id = :u",
                     {"w": workspace_id, "u": user_id})
    await tx.execute("update refresh_tokens set revoked_at = now() where user_id = :u and revoked_at is null",
                     {"u": user_id})
    await tx.execute("update password_reset_tokens set used_at = now() where user_id = :u and used_at is null",
                     {"u": user_id})


# ---- invites -------------------------------------------------------------------------------------


async def add_invite(tx: Tx, *, email: str, role: str, code_hash: str, created_by: uuid.UUID, days: int,
                     workspace_id: uuid.UUID | None = None, organisation_name: str | None = None,
                     listings: int | None = None) -> dict[str, Any]:
    """The new invite. An open one to the same address for the same place stops working: the latest link wins."""
    await tx.execute(
        "update invites set revoked_at = now() where email = :e and accepted_at is null and revoked_at is null "
        "and workspace_id is not distinct from cast(:w as uuid)", {"e": email, "w": workspace_id})
    row = await tx.fetch_one(
        "insert into invites (email, role, organisation_name, listings, workspace_id, code_hash, created_by, "
        "expires_at) values (:e, :r, :o, :l, :w, :h, :c, now() + make_interval(days => :d)) "
        f"returning {_INVITE}",
        {"e": email, "r": role, "o": organisation_name, "l": listings, "w": workspace_id, "h": code_hash,
         "c": created_by, "d": days})
    assert row is not None
    return row


async def find_invite(tx: Tx, code_hash: str, *, lock: bool = False) -> dict[str, Any] | None:
    row = await tx.fetch_one(f"select {_INVITE} from invites where code_hash = :h{' for update' if lock else ''}",
                             {"h": code_hash})
    if row and row["organisation_name"] is None:
        name = await tx.fetch_one("select name from workspaces where id = :w", {"w": row["workspace_id"]})
        return {**row, "organisation": name["name"] if name else ""}
    return {**row, "organisation": row["organisation_name"]} if row else None


async def open_invites(tx: Tx, workspace_id: uuid.UUID) -> list[dict[str, Any]]:
    """The organisation's own invites nobody has used yet."""
    return await tx.fetch_all(
        f"select {_INVITE} from invites where workspace_id = :w and organisation_name is null "
        "and accepted_at is null and revoked_at is null order by created_at desc limit 100", {"w": workspace_id})


async def organisation_invites(tx: Tx, before: Position | None, limit: int,
                               offset: int = 0) -> list[dict[str, Any]]:
    """Hirevine's invites to start an organisation, newest first."""
    where, params = "organisation_name is not null", {"n": limit, "o": offset}
    if before:
        where += " and (created_at, id) < (:at, :id)"
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all(f"select {_INVITE}, count(*) over () as total from invites where {where} "
                              "order by created_at desc, id desc limit :n offset :o", params)


async def get_invite(tx: Tx, invite_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select {_INVITE} from invites where id = :id for update", {"id": invite_id})


async def cancel_invite(tx: Tx, invite_id: uuid.UUID) -> dict[str, Any]:
    row = await tx.fetch_one(f"update invites set revoked_at = now() where id = :id returning {_INVITE}",
                             {"id": invite_id})
    assert row is not None
    return row


async def accept_invite(tx: Tx, invite_id: uuid.UUID, user_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
    await tx.execute("update invites set accepted_at = now(), accepted_by = :u, workspace_id = :w where id = :id",
                     {"u": user_id, "w": workspace_id, "id": invite_id})
