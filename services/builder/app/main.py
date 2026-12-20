"""The builder service: the listing builder chat (builder_agent and jd_policy_check graphs)."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_ai.budget import BudgetGate, budget_gate
from hirevine_ai.models import ai_settings
from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import STREAMING_PATHS, internal, public
from app.assistant.snapshot import ApplicationClient, HttpApplicationClient
from app.config import Settings, get_settings
from app.events.consumers import CONSUMERS
from app.tools import HttpListingClient, ListingClient, use_listing_client


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              listing: ListingClient | None = None, budget: BudgetGate | None = None,
              applications: ApplicationClient | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    use_listing_client(listing or HttpListingClient(settings))
    if ai_settings().model_provider == "fake":
        from app.graphs import offline

        offline.install()
        from app.assistant import offline as assistant_offline

        assistant_offline.install()
    app = create_service_app(settings, routers=[public, internal], db=db, mount_events=bus.mount,
                             idempotency_exclude=STREAMING_PATHS,
                             description="The listing builder chat (JD to draft listing and pipeline, chat edits as "
                                         "patches the manager approves) and the read-only pipeline assistant")
    app.state.bus = bus
    app.state.applications = applications or HttpApplicationClient(settings)
    app.state.budget = budget or budget_gate(settings, settings.plan_url)
    return app


app = build_app()
