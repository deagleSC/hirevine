"""Identity's public routes, under /v1/identity through the gateway.

The refresh token lives only in an httpOnly cookie scoped to /v1/identity; the access token is
returned in the body and kept in memory by the apps."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Query, Request, Response, status
from pydantic import BaseModel

from hirevine_core.auth import CurrentPrincipal, Principal, require_role, require_service
from hirevine_core.errors import Problem

from app.api.schemas import PasswordReset, SignIn, SignUp, TokenResponse, User, Workspace, WorkspaceUpdate
from app.config import Settings
from app.domain.auth import AuthService, Session
from app.repo import accounts

router = APIRouter(prefix="/v1/identity", tags=["identity"])
COOKIE_PATH = "/v1/identity"


def _auth(request: Request) -> AuthService:
    return request.app.state.auth


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def _client_ip(request: Request) -> str:
    # Vercel and the local gateway set x-forwarded-for; the first entry is the client.
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")


def _set_cookie(response: Response, settings: Settings, session: Session) -> None:
    response.set_cookie(
        settings.refresh_cookie_name, session.refresh_token,
        max_age=settings.refresh_token_ttl_days * 86400, path=COOKIE_PATH, httponly=True,
        secure=not settings.is_dev, samesite="lax", domain=settings.refresh_cookie_domain or None,
    )


def _clear_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(settings.refresh_cookie_name, path=COOKIE_PATH, httponly=True,
                           secure=not settings.is_dev, samesite="lax", domain=settings.refresh_cookie_domain or None)


async def _workspace(request: Request, principal: Principal) -> Workspace | None:
    if principal.workspace_id is None:
        return None
    async with request.app.state.db.transaction(principal.claims()) as tx:
        row = await accounts.get_workspace(tx, principal.workspace_id)
    return Workspace(**row) if row else None


async def _token_response(request: Request, response: Response, session: Session) -> TokenResponse:
    settings = _settings(request)
    _set_cookie(response, settings, session)
    response.headers["cache-control"] = "no-store"
    p = session.principal
    return TokenResponse(
        access_token=session.access_token, expires_in=settings.access_token_ttl_seconds,
        user=User(id=p.user_id, email=session.email, display_name=session.display_name, role=p.role,
                  workspace=await _workspace(request, p)),
    )


@router.post("/sign-up", response_model=TokenResponse, status_code=status.HTTP_201_CREATED,
             operation_id="identity_sign_up")
async def sign_up(body: SignUp, request: Request, response: Response) -> TokenResponse:
    """Managers get a workspace; candidates don't. Admin accounts are created with the CLI only."""
    session = await _auth(request).sign_up(
        email=body.email, password=body.password, display_name=body.display_name.strip(), role=body.role,
        workspace_name=(body.workspace_name or "").strip() or None, user_agent=request.headers.get("user-agent"))
    return await _token_response(request, response, session)


@router.post("/sign-in", response_model=TokenResponse, operation_id="identity_sign_in")
async def sign_in(body: SignIn, request: Request, response: Response) -> TokenResponse:
    session = await _auth(request).sign_in(email=body.email, password=body.password, ip=_client_ip(request),
                                           user_agent=request.headers.get("user-agent"))
    return await _token_response(request, response, session)


@router.post("/refresh", response_model=TokenResponse, operation_id="identity_refresh")
async def refresh(request: Request, response: Response) -> TokenResponse:
    """Rotates the refresh cookie and returns a new access token. Reusing an old cookie ends the session,
    except a retry within seconds whose replacement was never used."""
    settings = _settings(request)
    token = request.cookies.get(settings.refresh_cookie_name)
    if not token:
        raise Problem(401, "session_ended", "Your session has ended. Sign in again")
    try:
        session = await _auth(request).refresh(token, request.headers.get("user-agent"))
    except Problem as exc:
        if exc.code == "session_ended":
            # The cookie is dead; clear it so the browser stops sending it.
            from hirevine_core.errors import problem_response

            resp = problem_response(exc, request)
            _clear_cookie(resp, settings)
            return resp  # type: ignore[return-value]
        raise
    return await _token_response(request, response, session)


@router.post("/sign-out", status_code=status.HTTP_204_NO_CONTENT, operation_id="identity_sign_out")
async def sign_out(request: Request, response: Response) -> Response:
    settings = _settings(request)
    await _auth(request).sign_out(request.cookies.get(settings.refresh_cookie_name))
    out = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_cookie(out, settings)
    return out


@router.post("/password-reset", status_code=status.HTTP_204_NO_CONTENT, operation_id="identity_reset_password")
async def reset_password(body: PasswordReset, request: Request) -> None:
    """Choose a new password with a one-time link. Every session of the account ends."""
    await _auth(request).reset_password(body.token, body.password)


@router.get("/me", response_model=User, operation_id="identity_me")
async def me(request: Request, principal: CurrentPrincipal) -> User:
    async with request.app.state.db.transaction() as tx:
        user = await accounts.find_user(tx, principal.user_id)
    if user is None:
        raise Problem(401, "session_ended", "Your session has ended. Sign in again")
    return User(id=user["id"], email=user["email"], display_name=user["display_name"], role=user["role"],
                workspace=await _workspace(request, principal))


@router.patch("/workspace", response_model=Workspace, operation_id="identity_update_workspace")
async def update_workspace(body: WorkspaceUpdate, request: Request,
                           principal: Principal = require_role("manager")) -> Workspace:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    async with request.app.state.db.transaction(principal.claims()) as tx:
        row = await accounts.rename_workspace(tx, principal.workspace_id, body.name.strip())
    if row is None:
        raise Problem(404, "not_found", "Workspace not found")
    return Workspace(**row)


@router.get("/jwks.json", operation_id="identity_jwks", include_in_schema=False)
async def jwks(request: Request, response: Response) -> dict[str, Any]:
    response.headers["cache-control"] = "public, max-age=300"
    return request.app.state.signer.jwks


# ---- internal: other services (never routed by the gateway) -------------------------------------

internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)


@internal.get("/users/{user_id}")
async def internal_user(user_id: uuid.UUID, request: Request,
                        caller: str = require_service("application", "screening")) -> dict[str, Any]:
    """A candidate's name and email: application shows them to the manager, and screening redacts the name
    from the resume wherever it appears."""
    async with request.app.state.db.transaction() as tx:
        user = await accounts.find_user(tx, user_id)
    if user is None:
        raise Problem(404, "not_found", "No such user")
    return {"id": str(user["id"]), "email": user["email"], "display_name": user["display_name"], "role": user["role"]}


@internal.get("/workspaces/{workspace_id}")
async def internal_workspace(workspace_id: uuid.UUID, request: Request,
                             caller: str = require_service("listing")) -> dict[str, Any]:
    """The workspace name, which listing copies onto a published listing as the company."""
    async with request.app.state.db.transaction() as tx:
        row = await accounts.get_workspace(tx, workspace_id)
    if row is None:
        raise Problem(404, "not_found", "No such workspace")
    return {"id": str(row["id"]), "name": row["name"]}


# ---- internal: the admin service ---------------------------------------------------------------


class AdminUser(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: str
    status: str
    created_at: datetime
    workspace_id: uuid.UUID | None
    workspace_name: str | None


class AdminWorkspace(BaseModel):
    id: uuid.UUID
    name: str
    created_at: datetime
    owner_id: uuid.UUID | None
    owner_email: str | None
    owner_name: str | None
    owner_status: str | None


class StatusChange(BaseModel):
    status: Literal["active", "disabled"]


@internal.get("/admin/users", response_model=list[AdminUser])
async def admin_users(request: Request, q: str = Query("", max_length=120), role: str | None = None,
                      limit: int = Query(50, ge=1, le=200), caller: str = require_service("admin")) -> list[AdminUser]:
    async with request.app.state.db.transaction() as tx:
        rows = await accounts.search_users(tx, q.strip(), role, limit)
    return [AdminUser(**r) for r in rows]


@internal.get("/admin/users/{user_id}", response_model=AdminUser)
async def admin_user(user_id: uuid.UUID, request: Request, caller: str = require_service("admin")) -> AdminUser:
    async with request.app.state.db.transaction() as tx:
        row = await accounts.admin_user(tx, user_id)
    if row is None:
        raise Problem(404, "not_found", "No such user")
    return AdminUser(**row)


@internal.post("/admin/users/{user_id}/status", response_model=AdminUser)
async def admin_set_status(user_id: uuid.UUID, body: StatusChange, request: Request,
                           caller: str = require_service("admin")) -> AdminUser:
    """Suspend (disabled: sign-in refused and every session signed out) or reinstate an account. Admin
    accounts are managed from the command line, not from the admin app."""
    async with request.app.state.db.transaction() as tx:
        row = await accounts.admin_user(tx, user_id)
        if row is None:
            raise Problem(404, "not_found", "No such user")
        if row["role"] == "admin":
            raise Problem(409, "admin_account", "Admin accounts can't be suspended here")
        await accounts.set_status(tx, user_id, body.status)
        row = await accounts.admin_user(tx, user_id)
    assert row is not None
    return AdminUser(**row)


class PasswordResetLink(BaseModel):
    token: str
    expires_at: datetime


@internal.post("/admin/users/{user_id}/password-reset", response_model=PasswordResetLink, status_code=201)
async def admin_password_reset(user_id: uuid.UUID, request: Request,
                               caller: str = require_service("admin")) -> PasswordResetLink:
    """A one-time token for a link the admin sends. The password itself is chosen by the person."""
    token, expires_at = await _auth(request).create_password_reset(user_id)
    return PasswordResetLink(token=token, expires_at=expires_at)


@internal.get("/admin/workspaces", response_model=list[AdminWorkspace])
async def admin_workspaces(request: Request, q: str = Query("", max_length=120), limit: int = Query(50, ge=1, le=200),
                           caller: str = require_service("admin")) -> list[AdminWorkspace]:
    async with request.app.state.db.transaction() as tx:
        rows = await accounts.search_workspaces(tx, q.strip(), limit)
    return [AdminWorkspace(**r) for r in rows]


@internal.get("/admin/workspaces/{workspace_id}", response_model=AdminWorkspace)
async def admin_workspace(workspace_id: uuid.UUID, request: Request,
                          caller: str = require_service("admin")) -> AdminWorkspace:
    async with request.app.state.db.transaction() as tx:
        row = await accounts.admin_workspace(tx, workspace_id)
    if row is None:
        raise Problem(404, "not_found", "No such workspace")
    return AdminWorkspace(**row)
