"""The interview service: plans built from resume evidence at the invite, voice (LiveKit) and typed interviews
run by one interviewer graph with a server-side clock, and scoring where every theme's level needs a quote from
the candidate's answers. No audio is stored."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus

from app.api.internal_routes import internal
from app.api.routes import public
from app.config import Settings, get_settings
from app.domain import sessions
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, budget: BudgetGate | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    services = services or HttpServices(settings)
    budget = budget or budget_gate(settings, settings.plan_url)

    async def submit_expired() -> dict[str, int]:
        return await sessions.submit_expired(db, DEPS["bus"], settings.grace_seconds)

    async def score_waiting() -> dict[str, int]:
        return await sessions.score_waiting(db, DEPS["bus"], budget)

    bus = bus or EventBus(settings, db, CONSUMERS, crons=[
        Cron("submit-expired-interviews", "*/30 * * * *", submit_expired),
        Cron("score-waiting-interviews", "*/30 * * * *", score_waiting),
    ])
    DEPS.update(bus=bus, services=services, budget=budget, db=db, settings=settings)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             description="AI interviews: plans, voice and typed sessions, transcripts and scores")
    app.state.bus = bus
    app.state.budget = budget
    app.state.services = services
    app.state.submit_expired = submit_expired
    app.state.score_waiting = score_waiting
    return app


app = build_app()
