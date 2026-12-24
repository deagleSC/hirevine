from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


def _clean_email(v: str) -> str:
    return v.strip().lower()


class SignUp(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    display_name: str = Field(min_length=1, max_length=120)
    role: Literal["manager", "candidate"]
    workspace_name: str | None = Field(default=None, max_length=120)

    _email = field_validator("email")(_clean_email)


class SignIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    _email = field_validator("email")(_clean_email)


class PasswordReset(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=1, max_length=128)


class Workspace(BaseModel):
    id: uuid.UUID
    name: str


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
    name: str = Field(min_length=1, max_length=120)
