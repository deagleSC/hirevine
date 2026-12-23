"""The assessment service: online assessments (question pools, timed attempts, grading) and take-homes
(briefs, deadlines, GitHub and document hand-ins, review)."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus
from hirevine_storage import Storage, make_storage

from app.api.internal_routes import internal
from app.api.routes import public
from app.api.takehome_routes import UPLOAD_PATH, takehome
from app.config import Settings, get_settings
from app.domain import attempts, pools, takehomes
from app.domain.clients import HttpServices, Services
from app.domain.github import GitHub, HttpGitHub
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, budget: BudgetGate | None = None, github: GitHub | None = None,
              storage: Storage | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    services = services or HttpServices(settings)
    budget = budget or budget_gate(settings, settings.plan_url)
    github = github or HttpGitHub(settings)
    storage = storage or make_storage(UPLOAD_PATH)

    async def submit_expired() -> dict[str, int]:
        return await attempts.submit_expired(db, DEPS["bus"], settings.grace_seconds)

    async def grade_waiting() -> dict[str, int]:
        return await attempts.grade_waiting(db, DEPS["bus"], budget)

    async def resume_waiting_pools() -> dict[str, int]:
        return await pools.resume_waiting(db, DEPS["bus"], services, budget)

    async def review_waiting() -> dict[str, int]:
        return await takehomes.review_waiting(db, DEPS["bus"], budget, github, storage, settings)

    bus = bus or EventBus(settings, db, CONSUMERS, crons=[
        Cron("submit-expired-attempts", "*/30 * * * *", submit_expired),
        Cron("grade-waiting-attempts", "*/30 * * * *", grade_waiting),
        Cron("resume-waiting-pools", "*/30 * * * *", resume_waiting_pools),
        Cron("review-waiting-takehomes", "*/30 * * * *", review_waiting),
    ])
    DEPS.update(bus=bus, services=services, budget=budget, db=db, github=github, storage=storage, settings=settings)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public, takehome, internal], db=db, mount_events=bus.mount,
                             description="Online assessments and take-homes: question pools, timed attempts, hand-ins, "
                                         "grading and review")
    app.state.bus = bus
    app.state.budget = budget
    app.state.submit_expired = submit_expired
    app.state.grade_waiting = grade_waiting
    app.state.review_waiting = review_waiting
    app.state.github = github
    app.state.storage = storage
    return app


app = build_app()
