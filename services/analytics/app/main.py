"""The analytics service: read models built from hiring events (funnels, stage times, score distributions, AI
agreement, AI and voice cost), queried as the manager under RLS, and AI cost for the admin service."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.reports import router as reports
from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    services = services or HttpServices(settings)
    DEPS.update(settings=settings)
    app = create_service_app(settings, routers=[public, reports, internal], db=db, mount_events=bus.mount,
                             description="Analytics: funnels, stage times, scores, AI agreement, reports and AI cost")
    app.state.bus = bus
    app.state.services = services
    return app


app = build_app()
