"""The plan service's reserve-listing and release-listing commands, as the publish saga sees them.

With PLAN_URL set (the default from Phase 3) the saga calls the plan service, which counts the workspace's
grants. With PLAN_URL empty (unit tests, or running without the plan service) a stub in this service's
schema enforces the free plan's 2 listings.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Protocol

import httpx

from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_core.http import call_internal

from app.config import Settings
from app.repo import listings


@dataclass(frozen=True)
class Reservation:
    ok: bool
    quota: int


class PlanClient(Protocol):
    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> Reservation: ...
    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None: ...


class StubPlan:
    def __init__(self, db: Database, limit: int) -> None:
        self.db = db
        self.limit = limit

    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> Reservation:
        async with self.db.transaction() as tx:
            return Reservation(await listings.stub_reserve(tx, job_id, workspace_id, self.limit), self.limit)

    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
        async with self.db.transaction() as tx:
            await listings.stub_release(tx, job_id)


def _unavailable() -> Problem:
    return Problem(503, "plan_unavailable", "We could not check your plan. Please try again in a minute.")


class HttpPlan:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> Reservation:
        try:
            resp = await call_internal(self.settings, "plan", self.settings.plan_url, "POST",
                                       "/internal/reserve-listing",
                                       json={"job_id": str(job_id), "workspace_id": str(workspace_id)},
                                       idempotency_key=f"reserve-{job_id}")
        except httpx.HTTPError:
            raise _unavailable() from None
        if resp.status_code == 409:
            return Reservation(False, int(resp.json().get("listings_quota", 0)))
        if resp.status_code >= 400:
            raise _unavailable()
        return Reservation(True, int(resp.json()["listings_quota"]))

    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
        await call_internal(self.settings, "plan", self.settings.plan_url, "POST", "/internal/release-listing",
                            json={"job_id": str(job_id), "workspace_id": str(workspace_id)},
                            idempotency_key=f"release-{job_id}")


def plan_client(settings: Settings, db: Database) -> PlanClient:
    return HttpPlan(settings) if settings.plan_url else StubPlan(db, settings.free_plan_listings)
