"""The screening service: resume upload and resume analysis."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.cache import cache_in
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus
from hirevine_storage import Storage, make_storage

from app.api.routes import UPLOAD_PATH, internal, public
from app.config import Settings, get_settings
from app.domain import analysis
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, storage: Storage | None = None,
              budget: BudgetGate | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    services = services or HttpServices(settings)
    budget = budget or budget_gate(settings, settings.plan_url)

    async def resume_waiting() -> dict[str, int]:
        with cache_in(db):
            return await analysis.resume_waiting(db, DEPS["bus"], services, budget)

    bus = bus or EventBus(settings, db, CONSUMERS,
                          crons=[Cron("resume-waiting-analyses", "*/30 * * * *", resume_waiting)])
    storage = storage or make_storage(UPLOAD_PATH)
    DEPS.update(bus=bus, services=services, storage=storage, budget=budget, db=db)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             idempotency_exclude=[UPLOAD_PATH],
                             description="Resume upload and analysis: parse, redact, scan, score with verified quotes")
    app.state.bus = bus
    app.state.storage = storage
    app.state.budget = budget
    app.state.resume_waiting = resume_waiting
    return app


app = build_app()
