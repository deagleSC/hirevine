"""The outcome service: absolute and relative scores frozen when a closed listing settles, feedback drafted from
each candidate's cited evidence (`outcome_draft`), edited by the hiring team and released to every candidate at
once."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus

from app.api.exports import exports
from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.domain import reports
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS
from app.repo import exports as export_repo


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, budget: BudgetGate | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    services = services or HttpServices(settings)
    budget = budget or budget_gate(settings, settings.plan_url)

    async def draft_waiting() -> dict[str, int]:
        return await reports.draft_waiting(db, DEPS["bus"], services, budget, batch=settings.draft_batch,
                                           concurrency=settings.draft_concurrency)

    async def tidy_exports() -> dict[str, int]:
        async with db.transaction() as tx:
            return {"files_dropped": await export_repo.tidy(tx)}

    bus = bus or EventBus(settings, db, CONSUMERS, crons=[
        Cron("draft-waiting-outcomes", "*/30 * * * *", draft_waiting),
        Cron("tidy-exports", "15 * * * *", tidy_exports)])
    DEPS.update(bus=bus, services=services, budget=budget, db=db, settings=settings)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public, exports, internal], db=db, mount_events=bus.mount,
                             description="Outcomes: frozen scores, feedback drafts, edits and the release")
    app.state.bus = bus
    app.state.budget = budget
    app.state.services = services
    app.state.draft_waiting = draft_waiting
    app.state.tidy_exports = tidy_exports
    return app


app = build_app()
