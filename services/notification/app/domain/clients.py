from __future__ import annotations

import logging
import uuid
from typing import Protocol

from hirevine_core.http import call_internal

from app.config import Settings

log = logging.getLogger("hirevine.notification")


class Listings(Protocol):
    async def title(self, listing_id: uuid.UUID) -> str: ...


class HttpListings:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def title(self, listing_id: uuid.UUID) -> str:
        """Best effort: a notification without the title is better than none."""
        try:
            resp = await call_internal(self.s, "listing", self.s.listing_url, "GET",
                                       f"/internal/listings/{listing_id}/service-view")
            if resp.status_code == 200:
                return str(resp.json()["title"])
        except Exception:
            log.warning("could not read the title of listing %s", listing_id)
        return ""
