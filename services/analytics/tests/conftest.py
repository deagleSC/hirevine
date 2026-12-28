"""A fresh migrated database, fake listing and outcome services, and a helper that delivers an event to the
consumer that handles it, at a chosen time."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["analytics"])
KEYS = new_keypair()
ADMIN_SVC = new_keypair("admin-svc")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["analytics"],
    ANALYTICS_DATABASE_URL=URLS["analytics"],
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    ANALYTICS_SERVICE_TRUSTED_KEYS=json.dumps({"admin": ADMIN_SVC.public_pem}),
    ANALYTICS_SERVICE_SIGNING_KEY="",
    ANALYTICS_MODEL_PRICES=json.dumps({"openai/gpt-oss-120b": [10, 50]}),
    ANALYTICS_MODEL_PRICE_DEFAULT="20,80",
    ANALYTICS_VOICE_PRICE_INR_PER_MINUTE="2",
)

from hirevine_core.auth import issue_service_token  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import Envelope, EventBus  # noqa: E402
from hirevine_events.consumers import handle  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


class FakeServices:
    def __init__(self) -> None:
        self.pipelines: dict[uuid.UUID, list[dict[str, Any]]] = {}
        self.rows: list[dict[str, Any]] = []
        self.asked: list[list[uuid.UUID]] = []
        self.plans: dict[uuid.UUID, dict[str, Any]] = {}

    async def pipeline(self, listing_id: uuid.UUID) -> list[dict[str, Any]] | None:
        return self.pipelines.get(listing_id)

    async def decisions(self, listing_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
        self.asked.append(list(listing_ids))
        return [r for r in self.rows if r["listing_id"] in listing_ids]

    async def plan(self, workspace_id: uuid.UUID) -> dict[str, Any] | None:
        return self.plans.get(workspace_id)


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings()


@pytest.fixture(scope="session")
async def db(settings: Settings) -> AsyncIterator[Database]:
    database = Database(settings.database_url)
    yield database
    await database.dispose()


@pytest.fixture
def services() -> FakeServices:
    return FakeServices()


@pytest.fixture
async def client(settings: Settings, db: Database, services: FakeServices) -> AsyncIterator[AsyncClient]:
    bus = EventBus(settings, db, CONSUMERS, dispatcher=RecordingDispatcher())
    app = build_app(settings, db, bus, services)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def auth(role: str = "manager", workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=uuid.uuid4(), role=role,
                       workspace_id=(workspace_id or uuid.uuid4()) if role != "candidate" else None)
    return {"authorization": f"Bearer {tok}"}


def admin_service(settings: Settings) -> dict[str, str]:
    tok = issue_service_token(settings.model_copy(update={"service_name": "admin",
                                                          "service_signing_key": ADMIN_SVC.private_pem}), "analytics")
    return {"authorization": f"Bearer {tok}"}


BY_TYPE = {c.event_type: c for c in CONSUMERS}


async def deliver(db: Database, type: str, data: dict[str, Any], workspace_id: uuid.UUID | None,
                  at: datetime | None = None, subject: str | None = None) -> Envelope:
    env = Envelope.new(type=type, source="test", data=data, workspace_id=workspace_id,
                       subject=subject or str(data.get("stage_run_id") or data.get("application_id")
                                              or data.get("listing_id") or data.get("user_id") or uuid.uuid4()))
    if at is not None:
        env = env.model_copy(update={"time": at})
    await handle(db, BY_TYPE[type], env)
    return env
