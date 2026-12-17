"""The template service. Copy this folder to start a new service: rename it, set service_name, write
its migrations, routers and consumers, and add its prefix to gateway/routes.json."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.events.consumers import CONSUMERS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             description="Reference service: auth, RLS, outbox and an idempotent consumer")
    app.state.bus = bus
    return app


app = build_app()
