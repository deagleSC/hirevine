"""The plan service: listing quotas as a history of grants, applicant caps per listing, and the daily AI
budgets. Other services ask it synchronously (reserve a listing, admit an applicant, check the budget);
everything else arrives as events."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    DEPS.update(bus=bus, settings=settings)
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             description="Plans, listing quota grants, applicant caps and daily AI budgets")
    app.state.bus = bus
    return app


app = build_app()
