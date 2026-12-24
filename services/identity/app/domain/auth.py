"""The sign-up, sign-in, refresh and sign-out flows. All run with system claims, since no user is
known yet (or the user is proven only by a refresh token)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from hirevine_core.auth import Principal
from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.config import Settings
from app.domain import passwords
from app.domain.tokens import Signer, hash_refresh_token, new_refresh_token
from app.repo import accounts


@dataclass(frozen=True)
class Session:
    principal: Principal
    access_token: str
    refresh_token: str
    refresh_expires_at: datetime
    email: str
    display_name: str


class AuthService:
    def __init__(self, settings: Settings, db: Database, bus: EventBus, signer: Signer) -> None:
        self.settings = settings
        self.db = db
        self.bus = bus
        self.signer = signer

    async def _issue(self, tx, principal: Principal, email: str, name: str, user_agent: str | None,  # type: ignore[no-untyped-def]
                     family_id: uuid.UUID | None = None) -> tuple[Session, uuid.UUID]:
        token, token_hash = new_refresh_token()
        expires = datetime.now(UTC) + timedelta(days=self.settings.refresh_token_ttl_days)
        token_id = await accounts.insert_refresh_token(tx, principal.user_id, token_hash, family_id or uuid.uuid4(),
                                                       expires, user_agent)
        session = Session(principal, self.signer.access_token(principal), token, expires, email, name)
        return session, token_id

    async def sign_up(self, *, email: str, password: str, display_name: str,
                      role: Literal["manager", "candidate", "admin"], workspace_name: str | None,
                      user_agent: str | None) -> Session:
        _check_password(password)
        password_hash = passwords.hash_password(password)
        async with self.db.transaction() as tx:
            user_id = await accounts.create_user(tx, email, password_hash, role, display_name)
            if user_id is None:
                raise Problem(409, "email_taken", "An account with this email already exists")
            workspace_id = None
            if role == "manager":
                workspace_id = await accounts.create_workspace(tx, user_id, workspace_name or f"{display_name}'s team")
                await self.bus.publish(tx, self.bus.event(
                    "workspace.created", subject=workspace_id, workspace_id=workspace_id,
                    data={"workspace_id": workspace_id, "owner_id": user_id}))
            session, _ = await self._issue(tx, Principal(user_id, role, workspace_id), email, display_name, user_agent)
        return session

    async def sign_in(self, *, email: str, password: str, ip: str, user_agent: str | None) -> Session:
        s = self.settings
        async with self.db.transaction() as tx:
            limited = await accounts.hit_ip_limit(tx, ip, s.sign_in_attempts_per_ip, s.sign_in_window_minutes)
            user = await accounts.find_user_by_email(tx, email)
        if limited:
            raise Problem(429, "rate_limited", "Too many sign-in attempts. Try again in a few minutes")
        # Verify outside the transaction: argon2 is deliberately slow.
        ok = passwords.verify_password(user["password_hash"] if user else None, password)
        if user is None:
            raise _bad_credentials()
        if user["locked_until"] and user["locked_until"] > datetime.now(UTC):
            raise Problem(423, "account_locked", "Too many failed attempts. Try again in a few minutes")
        if not ok:
            # Committed before the error is raised, so the failure counts towards the lockout.
            async with self.db.transaction() as tx:
                await accounts.record_failed_login(tx, user["id"], s.max_failed_logins, s.lockout_minutes)
            raise _bad_credentials()
        if user["status"] != "active":
            raise Problem(403, "account_disabled", "This account is suspended",
                          detail="Contact Hirevine support if you think this is a mistake.")
        async with self.db.transaction() as tx:
            rehash = passwords.hash_password(password) if passwords.needs_rehash(user["password_hash"]) else None
            await accounts.record_successful_login(tx, user["id"], rehash)
            principal = Principal(user["id"], user["role"], user["workspace_id"])
            session, _ = await self._issue(tx, principal, user["email"], user["display_name"], user_agent)
        return session

    async def refresh(self, token: str, user_agent: str | None) -> Session:
        session: Session | None = None
        async with self.db.transaction() as tx:
            row = await accounts.find_refresh_token(tx, hash_refresh_token(token))
            # A page reloaded mid-refresh never receives the new cookie and sends the old one again. That retry is
            # let through for a few seconds, while nobody has used the replacement.
            retry = (row is not None and row["replaced_by"] is not None
                     and await accounts.supersede_unused(tx, row["id"], self.settings.refresh_retry_seconds))
            if row is not None and row["revoked_at"] is not None and not retry:
                # Reuse of a rotated token: someone else may hold it. End the whole session.
                await accounts.revoke_family(tx, row["family_id"])
            elif row is not None and row["expires_at"] > datetime.now(UTC):
                user = await accounts.find_user(tx, row["user_id"])
                if user is None or user["status"] != "active":
                    await accounts.revoke_family(tx, row["family_id"])
                else:
                    principal = Principal(user["id"], user["role"], user["workspace_id"])
                    session, new_id = await self._issue(tx, principal, user["email"], user["display_name"],
                                                        user_agent, family_id=row["family_id"])
                    await accounts.mark_replaced(tx, row["id"], new_id)
        if session is None:
            raise _session_ended()
        return session

    async def sign_out(self, token: str | None) -> None:
        if not token:
            return
        async with self.db.transaction() as tx:
            row = await accounts.find_refresh_token(tx, hash_refresh_token(token))
            if row:
                await accounts.revoke_family(tx, row["family_id"])

    async def create_password_reset(self, user_id: uuid.UUID) -> tuple[str, datetime]:
        """A link token for one account. A new one replaces any earlier one."""
        token, token_hash = new_refresh_token()
        expires = datetime.now(UTC) + timedelta(hours=self.settings.password_reset_ttl_hours)
        async with self.db.transaction() as tx:
            user = await accounts.find_user(tx, user_id)
            if user is None:
                raise Problem(404, "not_found", "No such user")
            if user["role"] == "admin":
                raise Problem(409, "admin_account", "Admin passwords can't be reset here")
            if user["status"] != "active":
                raise Problem(409, "account_disabled", "This account is suspended. Reinstate it first")
            await accounts.insert_password_reset(tx, user_id, token_hash, expires)
        return token, expires

    async def reset_password(self, token: str, password: str) -> None:
        """Set a new password with a link's token, and sign the account out everywhere."""
        _check_password(password)
        token_hash = hash_refresh_token(token)
        async with self.db.transaction() as tx:
            if await accounts.find_password_reset(tx, token_hash) is None:
                raise _reset_link_ended()
        # Hashed outside the transaction (argon2 is deliberately slow), and only for a real link.
        password_hash = passwords.hash_password(password)
        async with self.db.transaction() as tx:
            user_id = await accounts.use_password_reset(tx, token_hash)
            if user_id is None:
                raise _reset_link_ended()
            await accounts.set_password(tx, user_id, password_hash)


def _reset_link_ended() -> Problem:
    return Problem(410, "reset_link_ended", "This link has expired or was already used",
                   detail="Contact support for a new one.")


def _check_password(password: str) -> None:
    if not passwords.MIN_LENGTH <= len(password) <= passwords.MAX_LENGTH:
        raise Problem(422, "weak_password",
                      f"Use a password of {passwords.MIN_LENGTH} to {passwords.MAX_LENGTH} characters")


def _bad_credentials() -> Problem:
    return Problem(401, "invalid_credentials", "The email or password is not right")


def _session_ended() -> Problem:
    return Problem(401, "session_ended", "Your session has ended. Sign in again")
