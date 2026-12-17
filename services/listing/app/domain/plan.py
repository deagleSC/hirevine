"""The plan service's reserve-listing and release-listing commands, as the publish saga sees them.

Phase 1 runs against a stub (PLAN_URL unset) that keeps reservations in this service's schema and
enforces the free plan's 2 listings. Phase 3 sets PLAN_URL and the same saga calls the plan service.
"""

from __future__ import annotations

import uuid
from typing import Protocol

from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_core.http import call_internal

from app.config import Settings
from app.repo import listings


class PlanClient(Protocol):
    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> bool: ...
    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None: ...


class StubPlan:
    def __init__(self, db: Database, limit: int) -> None:
        self.db = db
        self.limit = limit

    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> bool:
        async with self.db.transaction() as tx:
            return await listings.stub_reserve(tx, job_id, workspace_id, self.limit)

    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
        async with self.db.transaction() as tx:
            await listings.stub_release(tx, job_id)


class HttpPlan:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def reserve(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> bool:
        resp = await call_internal(self.settings, "plan", self.settings.plan_url, "POST", "/internal/reserve-listing",
                                   json={"job_id": str(job_id), "workspace_id": str(workspace_id)},
                                   idempotency_key=f"reserve-{job_id}")
        if resp.status_code == 409:
            return False
        if resp.status_code >= 400:
            raise Problem(503, "plan_unavailable", "We couldn't check your plan. Try again in a minute.")
        return True

    async def release(self, job_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
        await call_internal(self.settings, "plan", self.settings.plan_url, "POST", "/internal/release-listing",
                            json={"job_id": str(job_id), "workspace_id": str(workspace_id)},
                            idempotency_key=f"release-{job_id}")


def plan_client(settings: Settings, db: Database) -> PlanClient:
    return HttpPlan(settings) if settings.plan_url else StubPlan(db, settings.free_plan_listings)
