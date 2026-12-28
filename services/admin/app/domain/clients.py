"""The internal APIs the admin service calls. One small class so tests swap in a fake transport."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from hirevine_core.errors import Problem, ProblemDocument
from hirevine_core.http import call_internal

from app.config import Settings

log = logging.getLogger("hirevine.admin")


class Downstream:
    def __init__(self, settings: Settings) -> None:
        self.s = settings

    def _url(self, service: str) -> str:
        if service == "identity":
            return self.s.identity_url
        if service == "listing":
            return self.s.listing_url
        if service == "plan":
            return self.s.plan_url
        url = self.s.job_service_urls.get(service)
        if not url:
            raise Problem(404, "unknown_service", f"No service called {service}")
        return url

    async def call(self, service: str, method: str, path: str, json: Any = None, *,
                   ok: tuple[int, ...] = (200, 201, 204)) -> Any:
        """Call `service` and return its JSON. Its own 4xx problems (not found, refused) pass through to
        the admin as they are; anything else becomes 503."""
        try:
            resp = await call_internal(self.s, service, self._url(service), method, path, json=json)
        except httpx.HTTPError:
            raise Problem(503, f"{service}_unavailable", f"The {service} service did not respond. Try again.") from None
        if resp.status_code in ok:
            return resp.json() if resp.content else None
        if 400 <= resp.status_code < 500 and resp.headers.get("content-type", "").startswith("application/problem"):
            body = resp.json()
            facts = {k: v for k, v in body.items() if k not in ProblemDocument.model_fields}
            raise Problem(resp.status_code, body.get("code", "refused"), body.get("title", "Refused"),
                          detail=body.get("detail"), **facts)
        log.warning("%s %s %s answered %s", service, method, path, resp.status_code)
        raise Problem(503, f"{service}_unavailable", f"The {service} service did not respond. Try again.")
