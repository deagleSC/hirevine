"""Identity's public routes, under /v1/identity through the gateway.

The refresh token lives only in an httpOnly cookie scoped to /v1/identity; the access token is
returned in the body and kept in memory by the apps."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from fastapi import APIRouter, Query, Request, Response, status
from pydantic import BaseModel, EmailStr, Field

from hirevine_core.auth import CurrentPrincipal, Principal, require_role, require_service
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, CursorPage, PageLimit, PageNumber, decode, turn

from app.api import schemas
from app.api.schemas import PasswordReset, SignIn, SignUp, TokenResponse, User, Workspace, WorkspaceUpdate
from app.config import Settings
from app.domain import teams as domain
from app.domain.auth import AuthService, Session
from app.repo import accounts, teams

router = APIRouter(prefix="/v1/identity", tags=["identity"])
COOKIE_PATH = "/v1/identity"
Manager = require_role("manager")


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
    async with request.app.state.db.transaction() as tx:
        row = await accounts.get_workspace(tx, principal.workspace_id)
        role = await teams.role_of(tx, principal.workspace_id, principal.user_id)
    return Workspace(**row, role=role) if row and role else None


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
    """Candidates sign themselves up. Managers need an invite's code, which puts them in its organisation. Admin
    accounts are created with the CLI only."""
    session = await _auth(request).sign_up(
        email=body.email, password=body.password, display_name=body.display_name, role=body.role,
        invite_code=body.invite_code, user_agent=request.headers.get("user-agent"))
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
                           principal: Principal = Manager) -> Workspace:
    """Rename the organisation. Its admins only."""
    async with request.app.state.db.transaction() as tx:
        workspace_id = await domain.require_admin(tx, principal)
        row = await accounts.rename_workspace(tx, workspace_id, body.name)
        assert row is not None
        await domain.publish(tx, request.app.state.bus, "renamed", workspace_id=workspace_id,
                             actor_id=principal.user_id, target_type="workspace", target_id=workspace_id)
    return Workspace(**row, role="admin")


# ---- organisations: invites and people ------------------------------------------------------------


@router.post("/invites/check", response_model=schemas.InviteOffer, operation_id="identity_check_invite")
async def check_invite(body: schemas.InviteCode, request: Request) -> schemas.InviteOffer:
    """What an invite link is for, or why it can't be used. The sign-up page for hiring teams opens with this."""
    async with request.app.state.db.transaction() as tx:
        row = await domain.open_invite(tx, body.code)
    return schemas.InviteOffer(**{k: row[k] for k in ("email", "organisation", "role", "listings", "expires_at")},
                               new_organisation=row["organisation_name"] is not None)


@router.get("/team", response_model=schemas.Team, operation_id="identity_team")
async def team(request: Request, principal: Principal = Manager) -> schemas.Team:
    """The organisation's people and open invites. Its admins only, like everything under /team."""
    async with request.app.state.db.transaction() as tx:
        workspace_id = await domain.require_admin(tx, principal)
        return schemas.Team(
            members=[schemas.TeamMember(**m) for m in await teams.members(tx, workspace_id)],
            invites=[_team_invite(i) for i in await teams.open_invites(tx, workspace_id)])


def _team_invite(row: dict[str, Any]) -> schemas.TeamInvite:
    return schemas.TeamInvite(**{k: row[k] for k in schemas.TeamInvite.model_fields})


@router.post("/team/invites", response_model=schemas.NewTeamInvite, status_code=201,
             operation_id="identity_invite_person")
async def invite_person(body: schemas.CreateTeamInvite, request: Request, response: Response,
                        principal: Principal = Manager) -> schemas.NewTeamInvite:
    """A single-use link for one address. Its code is returned once, and never logged."""
    async with request.app.state.db.transaction() as tx:
        row, code = await domain.invite_person(tx, request.app.state.bus, principal, email=body.email, role=body.role)
    response.headers["cache-control"] = "no-store"
    return schemas.NewTeamInvite(invite=_team_invite(row), code=code)


@router.post("/team/invites/{invite_id}/cancel", status_code=204, operation_id="identity_cancel_invite")
async def cancel_invite(invite_id: uuid.UUID, request: Request, principal: Principal = Manager) -> None:
    async with request.app.state.db.transaction() as tx:
        await domain.cancel_person(tx, request.app.state.bus, principal, invite_id)


@router.patch("/team/members/{user_id}", status_code=204, operation_id="identity_change_role")
async def change_role(user_id: uuid.UUID, body: schemas.ChangeRole, request: Request,
                      principal: Principal = Manager) -> None:
    async with request.app.state.db.transaction() as tx:
        await domain.change_role(tx, request.app.state.bus, principal, user_id, body.role)


@router.delete("/team/members/{user_id}", status_code=204, operation_id="identity_remove_member")
async def remove_member(user_id: uuid.UUID, request: Request, principal: Principal = Manager) -> None:
    """They lose access within 15 minutes, when the last access token they could hold ends."""
    async with request.app.state.db.transaction() as tx:
        await domain.remove(tx, request.app.state.bus, principal, user_id)


@router.post("/team/members/{user_id}/password-reset", response_model=schemas.TeamPasswordLink, status_code=201,
             operation_id="identity_team_password_link")
async def team_password_link(user_id: uuid.UUID, request: Request, response: Response,
                             principal: Principal = Manager) -> schemas.TeamPasswordLink:
    """A one-time link for a colleague who can't sign in. They choose the password; the admin never sees it."""
    auth = _auth(request)
    async with request.app.state.db.transaction() as tx:
        person = await domain.password_link(tx, request.app.state.bus, principal, user_id)
        token, expires_at = await auth.password_reset_in(tx, user_id)
    response.headers["cache-control"] = "no-store"
    return schemas.TeamPasswordLink(email=person["email"], token=token, expires_at=expires_at)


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
    admin_id: uuid.UUID | None
    admin_email: str | None
    admin_name: str | None
    admin_status: str | None
    people: int


class StatusChange(BaseModel):
    status: Literal["active", "disabled"]


@internal.get("/admin/users", response_model=CursorPage[AdminUser])
async def admin_users(request: Request, q: str = Query("", max_length=120), role: str | None = None,
                      cursor: str | None = None, page: PageNumber | None = None, limit: PageLimit = DEFAULT_LIMIT,
                      caller: str = require_service("admin")) -> CursorPage[AdminUser]:
    async with request.app.state.db.transaction() as tx:
        rows, rest = await turn(lambda n, o: accounts.search_users(tx, q.strip(), role, decode(cursor), n, o),
                                page, limit, "created_at")
    return CursorPage(items=[AdminUser(**r) for r in rows], **rest)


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
            raise Problem(409, "admin_account", "Admin accounts cannot be suspended here")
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


@internal.get("/admin/sign-ups")
async def admin_sign_ups(request: Request, first: date, last: date,
                         caller: str = require_service("admin")) -> CursorPage[dict[str, Any]]:
    """New accounts by day in India and role, for the admin app's Site visits page. Our own admins aren't counted."""
    async with request.app.state.db.transaction() as tx:
        return CursorPage.whole(await accounts.sign_ups(tx, first, last))


@internal.get("/admin/workspaces", response_model=CursorPage[AdminWorkspace])
async def admin_workspaces(request: Request, q: str = Query("", max_length=120), cursor: str | None = None,
                           page: PageNumber | None = None, limit: PageLimit = DEFAULT_LIMIT,
                           caller: str = require_service("admin")) -> CursorPage[AdminWorkspace]:
    async with request.app.state.db.transaction() as tx:
        rows, rest = await turn(lambda n, o: accounts.search_workspaces(tx, q.strip(), decode(cursor), n, o),
                                page, limit, "created_at")
    return CursorPage(items=[AdminWorkspace(**r) for r in rows], **rest)


@internal.get("/admin/workspaces/{workspace_id}", response_model=AdminWorkspace)
async def admin_workspace(workspace_id: uuid.UUID, request: Request,
                          caller: str = require_service("admin")) -> AdminWorkspace:
    async with request.app.state.db.transaction() as tx:
        row = await accounts.admin_workspace(tx, workspace_id)
    if row is None:
        raise Problem(404, "not_found", "No such workspace")
    return AdminWorkspace(**row)


@internal.get("/admin/workspaces/{workspace_id}/members", response_model=CursorPage[schemas.TeamMember])
async def admin_members(workspace_id: uuid.UUID, request: Request,
                        caller: str = require_service("admin")) -> CursorPage[schemas.TeamMember]:
    async with request.app.state.db.transaction() as tx:
        return CursorPage.whole([schemas.TeamMember(**m) for m in await teams.members(tx, workspace_id)])


class OrganisationInvite(schemas.TeamInvite):
    organisation: str
    listings: int
    accepted_at: datetime | None
    workspace_id: uuid.UUID | None


class CreateOrganisationInvite(BaseModel):
    organisation: schemas.Name
    email: EmailStr
    listings: int = Field(ge=1, le=50)
    expires_in_days: int = Field(ge=1, le=90)
    actor_id: uuid.UUID


class NewOrganisationInvite(BaseModel):
    invite: OrganisationInvite
    code: str


def _organisation_invite(row: dict[str, Any]) -> OrganisationInvite:
    return OrganisationInvite(**{k: v for k, v in row.items() if k in OrganisationInvite.model_fields},
                              organisation=row["organisation_name"])


@internal.get("/admin/invites", response_model=CursorPage[OrganisationInvite])
async def admin_invites(request: Request, cursor: str | None = None, page: PageNumber | None = None,
                        limit: PageLimit = DEFAULT_LIMIT,
                        caller: str = require_service("admin")) -> CursorPage[OrganisationInvite]:
    async with request.app.state.db.transaction() as tx:
        rows, rest = await turn(lambda n, o: teams.organisation_invites(tx, decode(cursor), n, o),
                                page, limit, "created_at")
    return CursorPage(items=[_organisation_invite(r) for r in rows], **rest)


@internal.post("/admin/invites", response_model=NewOrganisationInvite, status_code=201)
async def admin_create_invite(body: CreateOrganisationInvite, request: Request,
                              caller: str = require_service("admin")) -> NewOrganisationInvite:
    """Invite a new organisation's first admin. Accepting it makes the organisation."""
    async with request.app.state.db.transaction() as tx:
        row, code = await domain.invite_organisation(tx, name=body.organisation, email=body.email.lower(),
                                                     listings=body.listings, days=body.expires_in_days,
                                                     actor_id=body.actor_id)
    return NewOrganisationInvite(invite=_organisation_invite(row), code=code)


@internal.post("/admin/invites/{invite_id}/cancel", response_model=OrganisationInvite)
async def admin_cancel_invite(invite_id: uuid.UUID, request: Request,
                              caller: str = require_service("admin")) -> OrganisationInvite:
    async with request.app.state.db.transaction() as tx:
        row = await teams.get_invite(tx, invite_id)
        if row and row["organisation_name"] is None:
            row = None  # an organisation's own invite is its admins' to cancel
        return _organisation_invite(await domain.cancel(tx, row))
