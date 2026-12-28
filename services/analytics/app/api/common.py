"""What every analytics route needs from the request."""

from __future__ import annotations

from typing import Any

from fastapi import Request

from hirevine_core.auth import Principal
from hirevine_core.db import Database
from hirevine_core.errors import Problem

from app.domain.clients import Services


def db_of(request: Request) -> Database:
    return request.app.state.db


def services_of(request: Request) -> Services:
    return request.app.state.services


def claims_of(principal: Principal) -> dict[str, Any]:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    return principal.claims()
