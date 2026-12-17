"""Internal calls screening makes: the criteria of the pipeline version a candidate applied under, and the
candidate's name (removed from the resume wherever it appears). Protocols so tests swap in fakes."""

from __future__ import annotations

import uuid
from typing import Any, Protocol

from hirevine_core.http import call_internal

from app.config import Settings


class Services(Protocol):
    async def criteria(self, listing_id: uuid.UUID, version: int) -> list[dict[str, Any]]: ...
    async def names(self, user_id: uuid.UUID) -> list[str]: ...


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def criteria(self, listing_id: uuid.UUID, version: int) -> list[dict[str, Any]]:
        resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                   f"/internal/listings/{listing_id}/service-view?version={version}")
        resp.raise_for_status()  # a failure is retried by the event bus
        nodes = resp.json()["definition"]["nodes"]
        resume = next(n for n in nodes if n["type"] == "resume_analysis")
        return list(resume["criteria"])

    async def names(self, user_id: uuid.UUID) -> list[str]:
        resp = await call_internal(self.s, "identity", self.s.identity_url, "GET", f"/internal/users/{user_id}")
        resp.raise_for_status()
        d = resp.json()
        return [d.get("display_name") or "", (d.get("email") or "").split("@")[0]]
