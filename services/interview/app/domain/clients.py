"""Internal calls the interview service makes: the listing (title, JD, the interview node's settings), and
screening's resume analysis evidence and resume search. A Protocol so tests swap in a fake.

Evidence and search are best effort: an interview never fails because screening is slow. Without them the
plan comes from the focus areas and questions are not grounded in the resume.
"""

from __future__ import annotations

import logging
import uuid
from typing import Any, Protocol

from hirevine_core.http import call_internal

from app.config import Settings

log = logging.getLogger("hirevine.interview")


class Services(Protocol):
    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]: ...

    async def evidence(self, application_id: uuid.UUID) -> dict[str, Any] | None: ...

    async def resume_search(self, application_id: uuid.UUID, queries: list[str], k: int = 2,
                            exclude: list[int] | None = None) -> list[dict[str, Any]]: ...


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        q = f"?version={version}" if version else ""
        resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                   f"/internal/listings/{listing_id}/service-view{q}")
        resp.raise_for_status()  # a failure is retried by the event bus
        return resp.json()

    async def evidence(self, application_id: uuid.UUID) -> dict[str, Any] | None:
        try:
            resp = await call_internal(self.s, "screening", self.s.screening_url, "GET",
                                       f"/internal/applications/{application_id}/evidence")
            return resp.json() if resp.status_code == 200 else None
        except Exception as exc:
            log.warning("resume evidence unavailable for %s (%s)", application_id, exc)
            return None

    async def resume_search(self, application_id: uuid.UUID, queries: list[str], k: int = 2,
                            exclude: list[int] | None = None) -> list[dict[str, Any]]:
        try:
            resp = await call_internal(self.s, "screening", self.s.screening_url, "POST",
                                       f"/internal/applications/{application_id}/resume-search",
                                       json={"queries": [q[:2000] for q in queries if q.strip()][:8] or ["experience"],
                                             "k": k, "exclude": (exclude or [])[:100]})
            return list(resp.json()["excerpts"]) if resp.status_code == 200 else []
        except Exception as exc:
            log.warning("resume search unavailable for %s (%s)", application_id, exc)
            return []


def interview_node(listing: dict[str, Any]) -> dict[str, Any] | None:
    return next((n for n in listing["definition"]["nodes"] if n["type"] == "ai_interview"), None)


def criteria_of(listing: dict[str, Any]) -> list[dict[str, Any]]:
    node = next((n for n in listing["definition"]["nodes"] if n["type"] == "resume_analysis"), None)
    return list((node or {}).get("criteria") or [])
