"""The listing service: listings, pipeline versions and the publish saga."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.domain.plan import PlanClient, plan_client
from app.events.consumers import BUS, CONSUMERS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              plan: PlanClient | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    BUS["bus"] = bus
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             description="Listings, versioned pipelines and the publish saga")
    app.state.bus = bus
    app.state.plan = plan or plan_client(settings, db)
    return app


app = build_app()
