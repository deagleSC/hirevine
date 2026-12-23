"""Internal HTTP between services: a service token, enough time for a sleeping service to wake, and one retry.

A Vercel function nobody has called for a while takes 5 to 10 seconds to start. A call that ran out of time isn't
sent again: the service may still be working on it, and a second copy could do the work twice."""

from __future__ import annotations

from typing import Any

import httpx

from hirevine_core.auth import issue_service_token
from hirevine_core.config import ServiceSettings
from hirevine_core.telemetry import current_traceparent

TIMEOUT = httpx.Timeout(20.0, connect=5.0)


async def call_internal(
    settings: ServiceSettings, service: str, base_url: str, method: str, path: str,
    *, json: Any = None, idempotency_key: str | None = None,
) -> httpx.Response:
    if not path.startswith("/internal/"):
        raise ValueError("internal calls go to /internal/* routes")
    headers = {"authorization": f"Bearer {issue_service_token(settings, service)}"}
    if idempotency_key:
        headers["idempotency-key"] = idempotency_key
    if tp := current_traceparent():
        headers["traceparent"] = tp
    async with httpx.AsyncClient(base_url=base_url, timeout=TIMEOUT) as client:
        for attempt in range(2):
            try:
                resp = await client.request(method, path, json=json, headers=headers)
                if resp.status_code < 500 or attempt == 1:
                    return resp
            except httpx.ReadTimeout:
                raise
            except httpx.TransportError:
                if attempt == 1:
                    raise
    raise AssertionError("unreachable")
