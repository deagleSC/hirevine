"""The assessment service: online assessments (question pools, timed attempts, grading). Take-homes join it
in Phase 5."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus

from app.api.routes import public
from app.config import Settings, get_settings
from app.domain import attempts, pools
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, budget: BudgetGate | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    services = services or HttpServices(settings)
    budget = budget or budget_gate(settings, settings.plan_url)

    async def submit_expired() -> dict[str, int]:
        return await attempts.submit_expired(db, DEPS["bus"], settings.grace_seconds)

    async def grade_waiting() -> dict[str, int]:
        return await attempts.grade_waiting(db, DEPS["bus"], budget)

    async def resume_waiting_pools() -> dict[str, int]:
        return await pools.resume_waiting(db, DEPS["bus"], services, budget)

    bus = bus or EventBus(settings, db, CONSUMERS, crons=[
        Cron("submit-expired-attempts", "* * * * *", submit_expired),
        Cron("grade-waiting-attempts", "*/15 * * * *", grade_waiting),
        Cron("resume-waiting-pools", "*/15 * * * *", resume_waiting_pools),
    ])
    DEPS.update(bus=bus, services=services, budget=budget, db=db)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public], db=db, mount_events=bus.mount,
                             description="Online assessments: question pools, timed attempts with autosave, grading")
    app.state.bus = bus
    app.state.budget = budget
    app.state.submit_expired = submit_expired
    app.state.grade_waiting = grade_waiting
    return app


app = build_app()
