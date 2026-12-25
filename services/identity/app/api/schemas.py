from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator

# Postgres refuses NUL in text, so the pattern does too.
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$")]


def _clean_email(v: str) -> str:
    return v.strip().lower()


class SignUp(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    display_name: Name
    role: Literal["manager", "candidate"]
    invite_code: str | None = Field(default=None, max_length=200, description="Managers only, who need one")

    _email = field_validator("email")(_clean_email)


class SignIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    _email = field_validator("email")(_clean_email)


class PasswordReset(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=1, max_length=128)


OrganisationRole = Literal["admin", "member"]


class Workspace(BaseModel):
    """A manager's organisation, and what they may do there."""

    id: uuid.UUID
    name: str
    role: OrganisationRole


class User(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: Literal["manager", "candidate", "admin"]
    workspace: Workspace | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["Bearer"] = "Bearer"
    expires_in: int
    user: User


class WorkspaceUpdate(BaseModel):
    name: Name


# ---- organisations: invites and people -----------------------------------------------------------


class InviteCode(BaseModel):
    code: str = Field(min_length=1, max_length=200)


class InviteOffer(BaseModel):
    """What an invite is for, shown to whoever holds its link."""

    email: str
    organisation: str
    role: OrganisationRole
    new_organisation: bool = Field(description="Accepting it starts the organisation")
    listings: int | None = Field(description="How many listings a new organisation can publish")
    expires_at: datetime


class TeamMember(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: OrganisationRole
    status: Literal["active", "disabled"]
    joined_at: datetime


class TeamInvite(BaseModel):
    id: uuid.UUID
    email: str
    role: OrganisationRole
    status: Literal["open", "accepted", "cancelled", "expired"]
    created_at: datetime
    expires_at: datetime


class Team(BaseModel):
    members: list[TeamMember]
    invites: list[TeamInvite] = Field(description="The ones nobody has used yet")


class CreateTeamInvite(BaseModel):
    email: EmailStr
    role: OrganisationRole = "member"

    _email = field_validator("email")(_clean_email)


class NewTeamInvite(BaseModel):
    invite: TeamInvite
    code: str = Field(description="For the link to the sign-up page. Shown once")


class ChangeRole(BaseModel):
    role: OrganisationRole


class TeamPasswordLink(BaseModel):
    email: str
    token: str = Field(description="For the link to choose a new password. Shown once")
    expires_at: datetime
