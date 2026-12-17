"""The other services application calls while a person waits: listing, screening, identity and (from
Phase 3) plan. Each is a small protocol so tests swap in fakes."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from hirevine_core.errors import Problem
from hirevine_core.http import call_internal

from app.config import Settings


@dataclass(frozen=True)
class ListingInfo:
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    company: str
    status: str
    version: int
    definition: dict[str, Any]


@dataclass(frozen=True)
class ResumeInfo:
    id: uuid.UUID
    candidate_id: uuid.UUID
    status: str
    reason: str | None


@dataclass(frozen=True)
class UserInfo:
    display_name: str
    email: str


class Services(Protocol):
    async def listing(self, listing_id: uuid.UUID) -> ListingInfo | None: ...
    async def resume(self, resume_id: uuid.UUID, candidate_id: uuid.UUID) -> ResumeInfo | None: ...
    async def user(self, user_id: uuid.UUID) -> UserInfo | None: ...


def _unavailable(service: str) -> Problem:
    return Problem(503, f"{service}_unavailable", "We couldn't finish that just now. Try again in a minute.")


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def _get(self, service: str, base: str, path: str) -> dict[str, Any] | None:
        try:
            resp = await call_internal(self.s, service, base, "GET", path)
        except httpx.HTTPError:
            raise _unavailable(service) from None
        if resp.status_code == 404:
            return None
        if resp.status_code >= 400:
            raise _unavailable(service)
        return resp.json()

    async def listing(self, listing_id: uuid.UUID) -> ListingInfo | None:
        d = await self._get("listing", self.s.listing_url, f"/internal/listings/{listing_id}/service-view")
        if d is None:
            return None
        return ListingInfo(id=uuid.UUID(d["id"]), workspace_id=uuid.UUID(d["workspace_id"]), title=d["title"],
                           company=d.get("company", ""), status=d["status"], version=d["version"],
                           definition=d["definition"])

    async def resume(self, resume_id: uuid.UUID, candidate_id: uuid.UUID) -> ResumeInfo | None:
        d = await self._get("screening", self.s.screening_url,
                            f"/internal/resumes/{resume_id}?candidate_id={candidate_id}")
        if d is None:
            return None
        return ResumeInfo(id=uuid.UUID(d["id"]), candidate_id=uuid.UUID(d["candidate_id"]), status=d["status"],
                          reason=d.get("reason"))

    async def user(self, user_id: uuid.UUID) -> UserInfo | None:
        try:
            d = await self._get("identity", self.s.identity_url, f"/internal/users/{user_id}")
        except Problem:
            return None  # best effort: the board shows "Candidate" until the name is known
        return UserInfo(display_name=d["display_name"], email=d["email"]) if d else None
