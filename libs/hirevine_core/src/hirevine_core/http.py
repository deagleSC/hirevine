"""Internal HTTP between services: a service token, a 2-second timeout and one retry."""

from __future__ import annotations

from typing import Any

import httpx

from hirevine_core.auth import issue_service_token
from hirevine_core.config import ServiceSettings
from hirevine_core.telemetry import current_traceparent

TIMEOUT = httpx.Timeout(2.0)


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
            except httpx.TransportError:
                if attempt == 1:
                    raise
    raise AssertionError("unreachable")
