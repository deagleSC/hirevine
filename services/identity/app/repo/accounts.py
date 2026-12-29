"""SQL for the identity schema only."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.pagination import Position


async def find_user_by_email(tx: Tx, email: str) -> dict[str, Any] | None:
    return await tx.fetch_one(
        "select u.id, u.email, u.password_hash, u.status, u.failed_logins, u.locked_until, p.role, p.display_name, "
        "m.workspace_id, m.role as workspace_role from users u join profiles p on p.id = u.id "
        "left join workspace_members m on m.profile_id = p.id where u.email = :e", {"e": email})


async def find_user(tx: Tx, user_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(
        "select u.id, u.email, u.status, p.role, p.display_name, m.workspace_id, m.role as workspace_role from users u "
        "join profiles p on p.id = u.id left join workspace_members m on m.profile_id = p.id where u.id = :id",
        {"id": user_id})


async def create_user(tx: Tx, email: str, password_hash: str, role: str, display_name: str) -> uuid.UUID | None:
    row = await tx.fetch_one(
        "insert into users (email, password_hash) values (:e, :h) on conflict (email) do nothing returning id",
        {"e": email, "h": password_hash})
    if row is None:
        return None
    await tx.execute("insert into profiles (id, role, display_name) values (:id, :r, :n)",
                     {"id": row["id"], "r": role, "n": display_name})
    return row["id"]


async def create_workspace(tx: Tx, name: str) -> uuid.UUID:
    row = await tx.fetch_one("insert into workspaces (name) values (:n) returning id", {"n": name})
    assert row is not None
    return row["id"]


async def record_failed_login(tx: Tx, user_id: uuid.UUID, max_failed: int, lockout_minutes: int) -> None:
    await tx.execute(
        "update users set failed_logins = failed_logins + 1, "
        "locked_until = case when failed_logins + 1 >= :max then now() + make_interval(mins => :mins) "
        "else locked_until end, updated_at = now() where id = :id",
        {"id": user_id, "max": max_failed, "mins": lockout_minutes})


async def record_successful_login(tx: Tx, user_id: uuid.UUID, new_hash: str | None) -> None:
    await tx.execute(
        "update users set failed_logins = 0, locked_until = null, updated_at = now(), "
        "password_hash = coalesce(:h, password_hash) where id = :id", {"id": user_id, "h": new_hash})


async def hit_ip_limit(tx: Tx, ip: str, limit: int, window_minutes: int) -> bool:
    """Counts one sign-in attempt for `ip`; True when the IP is over its limit for the window."""
    row = await tx.fetch_one(
        "insert into sign_in_attempts (ip, window_start, attempts) values (:ip, now(), 1) "
        "on conflict (ip) do update set "
        "attempts = case when sign_in_attempts.window_start < now() - make_interval(mins => :w) then 1 "
        "else sign_in_attempts.attempts + 1 end, "
        "window_start = case when sign_in_attempts.window_start < now() - make_interval(mins => :w) then now() "
        "else sign_in_attempts.window_start end returning attempts",
        {"ip": ip, "w": window_minutes})
    return bool(row and row["attempts"] > limit)


# ---- refresh tokens ----------------------------------------------------------------------------


async def insert_refresh_token(tx: Tx, user_id: uuid.UUID, token_hash: str, family_id: uuid.UUID,
                               expires_at: datetime, user_agent: str | None) -> uuid.UUID:
    row = await tx.fetch_one(
        "insert into refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent) "
        "values (:u, :h, :f, :x, :ua) returning id",
        {"u": user_id, "h": token_hash, "f": family_id, "x": expires_at, "ua": (user_agent or "")[:300]})
    assert row is not None
    return row["id"]


async def find_refresh_token(tx: Tx, token_hash: str) -> dict[str, Any] | None:
    # Locked so two refreshes racing with the same token can't both rotate it.
    return await tx.fetch_one(
        "select id, user_id, family_id, expires_at, revoked_at, replaced_by from refresh_tokens "
        "where token_hash = :h for update",
        {"h": token_hash})


async def supersede_unused(tx: Tx, token_id: uuid.UUID, grace_seconds: int) -> bool:
    """Whether `token_id` was rotated within the grace period and its replacement never used. Revokes that
    replacement, so the session still has one live token, and leaves the caller to issue another."""
    row = await tx.fetch_one(
        "update refresh_tokens n set revoked_at = now() from refresh_tokens t where t.id = :id "
        "and n.id = t.replaced_by and n.revoked_at is null "
        "and t.revoked_at > now() - make_interval(secs => :g) returning n.id",
        {"id": token_id, "g": grace_seconds})
    return row is not None


async def revoke_family(tx: Tx, family_id: uuid.UUID) -> None:
    await tx.execute("update refresh_tokens set revoked_at = now() where family_id = :f and revoked_at is null",
                     {"f": family_id})


async def mark_replaced(tx: Tx, token_id: uuid.UUID, replaced_by: uuid.UUID) -> None:
    # A retry keeps the first rotation's time, so repeating it can't stretch the grace period.
    await tx.execute("update refresh_tokens set revoked_at = coalesce(revoked_at, now()), replaced_by = :r "
                     "where id = :id",
                     {"id": token_id, "r": replaced_by})


async def rename_workspace(tx: Tx, workspace_id: uuid.UUID, name: str) -> dict[str, Any] | None:
    return await tx.fetch_one("update workspaces set name = :n where id = :id returning id, name",
                              {"id": workspace_id, "n": name})


async def get_workspace(tx: Tx, workspace_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one("select id, name from workspaces where id = :id", {"id": workspace_id})


# ---- password reset ------------------------------------------------------------------------------


async def insert_password_reset(tx: Tx, user_id: uuid.UUID, token_hash: str, expires_at: datetime) -> None:
    # The user row is locked so two links made at once can't both stay live.
    await tx.execute("select 1 from users where id = :u for update", {"u": user_id})
    await tx.execute("update password_reset_tokens set used_at = now() where user_id = :u and used_at is null",
                     {"u": user_id})
    await tx.execute("insert into password_reset_tokens (user_id, token_hash, expires_at) values (:u, :h, :x)",
                     {"u": user_id, "h": token_hash, "x": expires_at})


_LIVE_RESET = ("t.token_hash = :h and t.used_at is null and t.expires_at > now() "
               "and u.id = t.user_id and u.status = 'active'")


async def find_password_reset(tx: Tx, token_hash: str) -> dict[str, Any] | None:
    return await tx.fetch_one(f"select t.id from password_reset_tokens t, users u where {_LIVE_RESET}",
                              {"h": token_hash})


async def use_password_reset(tx: Tx, token_hash: str) -> uuid.UUID | None:
    """Spend a live token; None when it isn't live any more (two submissions at once: one wins)."""
    row = await tx.fetch_one("update password_reset_tokens t set used_at = now() from users u "
                             f"where {_LIVE_RESET} returning t.user_id", {"h": token_hash})
    return row["user_id"] if row else None


async def set_display_name(tx: Tx, user_id: uuid.UUID, name: str) -> None:
    await tx.execute("update profiles set display_name = :n where id = :id", {"n": name, "id": user_id})


async def set_password(tx: Tx, user_id: uuid.UUID, password_hash: str) -> None:
    """The new password, with any lockout lifted and every session signed out."""
    await tx.execute("update users set password_hash = :h, failed_logins = 0, locked_until = null, "
                     "updated_at = now() where id = :id", {"h": password_hash, "id": user_id})
    await tx.execute("update refresh_tokens set revoked_at = now() where user_id = :id and revoked_at is null",
                     {"id": user_id})


# ---- admin -------------------------------------------------------------------------------------

_ADMIN_USER = (
    "select u.id, u.email, u.status, u.created_at, p.role, p.display_name, m.workspace_id, w.name as workspace_name "
    "from users u join profiles p on p.id = u.id "
    "left join workspace_members m on m.profile_id = u.id left join workspaces w on w.id = m.workspace_id "
)


async def search_users(tx: Tx, q: str, role: str | None, before: Position | None, limit: int,
                       offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["true"], {"n": limit, "o": offset}
    if q:
        where.append("(u.email::text ilike :q or p.display_name ilike :q or w.name ilike :q)")
        params["q"] = f"%{q}%"
    if role:
        where.append("p.role = :role")
        params["role"] = role
    if before:
        where.append("(u.created_at, u.id) < (:at, :id)")
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all("select *, count(*) over () as total "
                              f"from ({_ADMIN_USER} where {' and '.join(where)}) found "
                              "order by created_at desc, id desc limit :n offset :o", params)


async def sign_ups(tx: Tx, first: date, last: date) -> list[dict[str, Any]]:
    day = "(u.created_at at time zone 'Asia/Kolkata')::date"
    return await tx.fetch_all(
        f"select {day} as day, p.role, count(*)::int as n from users u join profiles p on p.id = u.id "
        f"where p.role <> 'admin' and {day} between :a and :b group by 1, 2 order by 1, 2", {"a": first, "b": last})


async def admin_user(tx: Tx, user_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"{_ADMIN_USER} where u.id = :id", {"id": user_id})


async def set_status(tx: Tx, user_id: uuid.UUID, status: str) -> None:
    await tx.execute("update users set status = :s, updated_at = now() where id = :id", {"s": status, "id": user_id})
    if status != "active":  # signs them out everywhere: no refresh token works any more
        await tx.execute("update refresh_tokens set revoked_at = now() where user_id = :id and revoked_at is null",
                         {"id": user_id})


_ADMIN_WORKSPACE = (
    "select w.id, w.name, w.created_at, a.id as admin_id, a.email as admin_email, a.display_name as admin_name, "
    "a.status as admin_status, (select count(*) from workspace_members c where c.workspace_id = w.id) as people "
    # Whoever has been an admin the longest stands for the organisation in a list.
    "from workspaces w left join lateral (select u.id, u.email, u.status, p.display_name from workspace_members m "
    "join users u on u.id = m.profile_id join profiles p on p.id = m.profile_id "
    "where m.workspace_id = w.id and m.role = 'admin' order by m.created_at, u.id limit 1) a on true "
)


async def search_workspaces(tx: Tx, q: str, before: Position | None, limit: int,
                            offset: int = 0) -> list[dict[str, Any]]:
    where, params = ["true"], {"n": limit, "o": offset}
    if q:
        where.append("(w.name ilike :q or exists (select 1 from workspace_members m "
                     "join users u on u.id = m.profile_id where m.workspace_id = w.id and u.email::text ilike :q))")
        params["q"] = f"%{q}%"
    if before:
        where.append("(w.created_at, w.id) < (:at, :id)")
        params |= {"at": before[0], "id": before[1]}
    return await tx.fetch_all("select *, count(*) over () as total "
                              f"from ({_ADMIN_WORKSPACE} where {' and '.join(where)}) found "
                              "order by created_at desc, id desc limit :n offset :o", params)


async def admin_workspace(tx: Tx, workspace_id: uuid.UUID) -> dict[str, Any] | None:
    return await tx.fetch_one(f"{_ADMIN_WORKSPACE} where w.id = :id", {"id": workspace_id})
