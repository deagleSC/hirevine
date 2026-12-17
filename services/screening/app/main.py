"""The screening service: resume upload and resume analysis."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus
from hirevine_storage import Storage, make_storage

from app.api.routes import UPLOAD_PATH, internal, public
from app.config import Settings, get_settings
from app.domain.clients import HttpServices, Services
from app.events.consumers import CONSUMERS, DEPS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None, storage: Storage | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    storage = storage or make_storage(UPLOAD_PATH)
    services = services or HttpServices(settings)
    DEPS.update(bus=bus, services=services, storage=storage)
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             idempotency_exclude=[UPLOAD_PATH],
                             description="Resume upload and analysis: parse, redact, scan, score with verified quotes")
    app.state.bus = bus
    app.state.storage = storage
    return app


app = build_app()
