"""The notification service: in-app notifications and their live stream."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import public
from app.config import Settings, get_settings
from app.domain.clients import HttpListings, Listings
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              listings: Listings | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    DEPS.update(listings=listings or HttpListings(settings))
    app = create_service_app(settings, routers=[public], db=db, mount_events=bus.mount,
                             description="In-app notifications and their live stream (SSE)")
    app.state.bus = bus
    return app


app = build_app()
