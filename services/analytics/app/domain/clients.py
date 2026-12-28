"""Internal reads analytics makes when a page is opened: the listing's pipeline (stage order, labels and pass
marks) and the frozen outcome decisions and absolute scores. Both are best effort: without the pipeline the nodes
come in the usual order with the default pass mark, and without outcome the page leaves out the shortlist and the
final score distribution. A Protocol so tests swap in a fake."""

from __future__ import annotations

import logging
import uuid
from itertools import batched
from typing import Any, Protocol

from hirevine_core.http import call_internal

from app.config import Settings

#: The most listings the outcome service answers for in one request.
DECISIONS_AT_ONCE = 200

log = logging.getLogger("hirevine.analytics")


class Services(Protocol):
    async def pipeline(self, listing_id: uuid.UUID) -> list[dict[str, Any]] | None: ...

    async def decisions(self, listing_ids: list[uuid.UUID]) -> list[dict[str, Any]]: ...

    async def plan(self, workspace_id: uuid.UUID) -> dict[str, Any] | None: ...


class HttpServices:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def pipeline(self, listing_id: uuid.UUID) -> list[dict[str, Any]] | None:
        try:
            resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                       f"/internal/listings/{listing_id}/service-view")
            if resp.status_code != 200:
                return None
            return list(resp.json()["definition"]["nodes"])
        except Exception as exc:
            log.warning("pipeline of %s unavailable (%s)", listing_id, exc)
            return None

    async def decisions(self, listing_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        try:
            for some in batched(listing_ids, DECISIONS_AT_ONCE, strict=False):
                resp = await call_internal(self.s, "outcome", self.s.outcome_url, "POST", "/internal/decisions",
                                           json={"listing_ids": [str(i) for i in some]})
                resp.raise_for_status()
                rows += resp.json()["rows"]
        except Exception as exc:
            # All or nothing: a shortlist counted from some of the listings would look like the whole number.
            log.warning("outcome decisions unavailable (%s)", exc)
            return []
        return rows

    async def plan(self, workspace_id: uuid.UUID) -> dict[str, Any] | None:
        try:
            resp = await call_internal(self.s, "plan", self.s.plan_url, "GET",
                                       f"/internal/workspaces/{workspace_id}/plan")
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            log.warning("plan of %s unavailable (%s)", workspace_id, exc)
            return None
