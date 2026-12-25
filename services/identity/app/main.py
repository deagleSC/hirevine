"""The identity service: email and password auth, sessions, profiles, workspaces and roles."""

from __future__ import annotations

import json

from fastapi import FastAPI

from hirevine_core.app import create_service_app
from hirevine_core.auth import AccessTokenVerifier, JwksCache
from hirevine_core.db import Database
from hirevine_events import EventBus

from app.api.routes import internal, router
from app.config import Settings, get_settings
from app.domain.auth import AuthService
from app.domain.tokens import Signer

AUTH_PATHS = ("/v1/identity/sign-in", "/v1/identity/sign-up", "/v1/identity/refresh", "/v1/identity/sign-out")
# These answer once with a link's code, which is only ever kept hashed.
LINK_PATHS = ("/v1/identity/team/invites", "/v1/identity/team/members/*/password-reset", "/internal/admin/invites",
              "/internal/admin/users/*/password-reset")


def build_app(settings: Settings | None = None, db: Database | None = None, bus: EventBus | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = db or Database(settings.database_url, settings.db_pool_size)
    bus = bus or EventBus(settings, db, consumers=[])
    signer = Signer(settings)
    # Identity checks its own tokens against its own keys, with no HTTP round trip.
    verifier = AccessTokenVerifier(settings, JwksCache(inline=json.dumps(signer.jwks)))
    app = create_service_app(
        settings, routers=[router, internal], db=db, mount_events=bus.mount, verifier=verifier,
        # Session responses carry tokens, which must never be stored for replay.
        idempotency_exclude=(*AUTH_PATHS, *LINK_PATHS),
        description="Sign-up, sign-in, refresh, sign-out, profile, organisations and their people; publishes the JWKS",
    )
    app.state.bus = bus
    app.state.signer = signer
    app.state.auth = AuthService(settings, db, bus, signer)
    return app


app = build_app()
