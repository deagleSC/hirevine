"""Internal calls assessment makes: the listing (title, JD and the pipeline of one version) it writes questions
from. A Protocol so tests swap in a fake."""

from __future__ import annotations

import uuid
from typing import Any, Protocol

from hirevine_core.http import call_internal

from app.config import Settings


class Services(Protocol):
    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]: ...


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        q = f"?version={version}" if version else ""
        resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                   f"/internal/listings/{listing_id}/service-view{q}")
        resp.raise_for_status()  # a failure is retried by the event bus
        return resp.json()


def oa_node(listing: dict[str, Any]) -> dict[str, Any] | None:
    return next((n for n in listing["definition"]["nodes"] if n["type"] == "online_assessment"), None)


def skills_of(listing: dict[str, Any]) -> list[str]:
    """What the questions test: the resume criteria, must-haves and heavier ones first, then the interview's
    focus areas."""
    nodes = {n["type"]: n for n in listing["definition"]["nodes"]}
    criteria = sorted(nodes["resume_analysis"]["criteria"], key=lambda c: (not c.get("must_have"), -c.get("weight", 3)))
    skills = [c["name"] for c in criteria]
    for area in (nodes.get("ai_interview") or {}).get("focus_areas", []):
        if area.casefold() not in {s.casefold() for s in skills}:
            skills.append(area)
    return skills[:10]
