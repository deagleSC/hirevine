"""The service app factory: every service gets the same health checks, errors, logging, tracing,
CORS, idempotency and Inngest endpoint by calling `create_service_app`."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Callable, Sequence
from contextlib import asynccontextmanager
from typing import Any

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from hirevine_core.auth import AccessTokenVerifier
from hirevine_core.config import ServiceSettings
from hirevine_core.db import Database
from hirevine_core.errors import Problem, document_errors, install_error_handlers
from hirevine_core.idempotency import IdempotencyMiddleware
from hirevine_core.logging import configure_logging
from hirevine_core.telemetry import setup_telemetry

log = logging.getLogger("hirevine.app")


def create_service_app(
    settings: ServiceSettings,
    *,
    routers: Sequence[APIRouter] = (),
    db: Database | None = None,
    version: str = "0.1.0",
    description: str = "",
    mount_events: Callable[[FastAPI], None] | None = None,
    idempotency_exclude: Sequence[str] = (),
    verifier: AccessTokenVerifier | None = None,
    on_startup: Callable[[FastAPI], Any] | None = None,
) -> FastAPI:
    configure_logging(settings.service_name, settings.log_level)
    database = db or (Database(settings.database_url, settings.db_pool_size) if settings.database_url else None)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if on_startup:
            await on_startup(app)
        yield
        if database:
            await database.dispose()

    app = FastAPI(
        title=f"hirevine {settings.service_name}",
        version=version,
        description=description,
        lifespan=lifespan,
        docs_url="/docs" if settings.is_dev else None,
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.db = database
    app.state.verifier = verifier or AccessTokenVerifier(settings)

    install_error_handlers(app)
    document_errors(app)
    if database:
        app.add_middleware(IdempotencyMiddleware, db=database, exclude=idempotency_exclude)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["authorization", "content-type", "idempotency-key", "traceparent", "tracestate"],
        expose_headers=["idempotent-replayed", "retry-after"],
    )

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> dict[str, str]:
        return {"status": "ok", "service": settings.service_name}

    @app.get("/readyz", include_in_schema=False)
    async def readyz() -> dict[str, str]:
        if database is None:
            return {"status": "ok", "database": "none"}
        try:
            await database.ping()
        except Exception as exc:
            raise Problem(503, "database_unavailable", "The database is not reachable") from exc
        return {"status": "ok", "database": "ok"}

    for router in routers:
        app.include_router(router)
    if mount_events:
        mount_events(app)
    setup_telemetry(app, settings)
    return app
