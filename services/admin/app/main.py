"""The admin service: the admin API for the admin app, the append-only audit log, the moderation record and
support requests. Changes go through the owning service's internal API; this service records who did what and why."""

from __future__ import annotations

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api import enquiries, invites, observability, roadmap, site, support
from app.api.routes import public
from app.config import Settings, get_settings
from app.domain.clients import Downstream
from app.domain.site import SiteVisits
from app.domain.vendors import Vendors
from app.events.consumers import CONSUMERS


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None,
              downstream: Downstream | None = None, vendors: Vendors | None = None,
              site_visits: SiteVisits | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, CONSUMERS)
    app = create_service_app(settings, db=db, mount_events=bus.mount,
                             routers=[public, support.public, support.inbox, invites.desk,
                                      enquiries.public, enquiries.desk, roadmap.desk,
                                      observability.desk, site.desk],
                             description="The admin API: users, workspaces, plan limits, moderation, AI usage, "
                                         "jobs, support requests, enquiries, invites, the roadmap board, "
                                         "vendor health, site visits and the audit log")
    app.state.bus = bus
    app.state.downstream = downstream or Downstream(settings)
    app.state.vendors = vendors or Vendors(settings)
    app.state.site_visits = site_visits or SiteVisits(settings)
    app.state.admin_emails = {}
    return app


app = build_app()
