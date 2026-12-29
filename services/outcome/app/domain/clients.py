"""Internal calls the outcome service makes: the listing (title, company, the pipeline's steps and weights), every
candidate's stage runs (application), and the evidence each scored step kept (screening, assessment, interview).
A Protocol so tests swap in a fake.

The listing and the runs are required: without them nothing is frozen, and the event is retried. Evidence is best
effort: a step whose service is down drafts without its items (and a draft with no items uses fewer points).
"""

from __future__ import annotations

import logging
import uuid
from typing import Any, Protocol

from hirevine_ai.stage_evidence import item, strength_of_level
from hirevine_core.http import call_internal

from app.config import Settings

log = logging.getLogger("hirevine.outcome")

S_MAX = 4  # resume criteria are scored 0 to 4
LEVELS = {0: "No evidence", 1: "Weak", 2: "Adequate", 3: "Strong", 4: "Exceptional"}


class Services(Protocol):
    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]: ...

    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> list[dict[str, Any]]: ...

    async def evidence(self, application_id: uuid.UUID, node_types: list[str]) -> list[dict[str, Any]]: ...

    async def record(self, application_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]: ...

    async def transcript(self, application_id: uuid.UUID) -> list[dict[str, Any]]: ...


def resume_items(d: dict[str, Any]) -> list[dict[str, Any]]:
    """Screening's criteria (0 to 4 each, with a verified quote) as evidence items."""
    out = []
    for c in d.get("criteria", []):
        level = int(c.get("score") or 0)
        out.append(item(ref=f"rs:{c['criterion_id']}", node_type="resume_analysis", name=c["name"],
                        strength=strength_of_level(level, S_MAX), level=f"{LEVELS.get(level, '')} ({level} of 4)",
                        note=c.get("rationale", ""),
                        quotes=[c["quote"]] if c.get("verified") and c.get("quote") else []).model_dump())
    return out


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        q = f"?version={version}" if version else ""
        resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                   f"/internal/listings/{listing_id}/service-view{q}")
        resp.raise_for_status()
        return resp.json()

    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> list[dict[str, Any]]:
        resp = await call_internal(self.s, "application", self.s.application_url, "GET",
                                   f"/internal/listings/{listing_id}/snapshot?workspace_id={workspace_id}")
        resp.raise_for_status()
        return list(resp.json()["rows"])

    async def record(self, application_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        """One candidate's facts, stages and history, for an exported report."""
        resp = await call_internal(self.s, "application", self.s.application_url, "GET",
                                   f"/internal/applications/{application_id}/record?workspace_id={workspace_id}")
        resp.raise_for_status()
        return resp.json()

    async def transcript(self, application_id: uuid.UUID) -> list[dict[str, Any]]:
        d = await self._get("interview", self.s.interview_url, f"/internal/applications/{application_id}/transcript")
        return list((d or {}).get("turns", []))

    async def _get(self, service: str, base: str, path: str) -> dict[str, Any] | None:
        try:
            resp = await call_internal(self.s, service, base, "GET", path)
            return resp.json() if resp.status_code == 200 else None
        except Exception as exc:
            log.warning("evidence from %s unavailable (%s)", service, exc)
            return None

    async def evidence(self, application_id: uuid.UUID, node_types: list[str]) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        if "resume_analysis" in node_types:
            d = await self._get("screening", self.s.screening_url, f"/internal/applications/{application_id}/evidence")
            items += resume_items(d) if d else []
        if {"online_assessment", "take_home"} & set(node_types):
            d = await self._get("assessment", self.s.assessment_url,
                                f"/internal/applications/{application_id}/evidence")
            items += [i for i in (d or {}).get("items", []) if i["node_type"] in node_types]
        if "ai_interview" in node_types:
            d = await self._get("interview", self.s.interview_url, f"/internal/applications/{application_id}/evidence")
            items += (d or {}).get("items", [])
        return items
