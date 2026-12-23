"""The application service: applications, consents, stage runs and the stage-run state machine."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import Cron, EventBus

from app.api.routes import internal, public
from app.config import Settings, get_settings
from app.domain import applications as domain
from app.domain import closures
from app.domain.clients import HttpServices, Services
from app.events.consumers import BUS, CONSUMERS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              services: Services | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    async def mark_missed() -> dict[str, int]:
        async with db.transaction() as tx:
            return {"missed": await domain.mark_missed(tx)}

    async def sweep_closures() -> dict[str, int]:
        return await closures.sweep(db, BUS["bus"])

    bus = bus or EventBus(settings, db, CONSUMERS, crons=[
        Cron("mark-missed-stages", "*/30 * * * *", mark_missed),
        Cron("settle-closed-listings", "*/30 * * * *", sweep_closures),
    ])
    BUS["bus"] = bus
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             description="Applications, consents, stage runs and the stage-run state machine")
    app.state.bus = bus
    app.state.services = services or HttpServices(settings)
    app.state.mark_missed = mark_missed
    app.state.sweep_closures = sweep_closures
    return app


app = build_app()
