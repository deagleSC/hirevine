"""A fresh migrated database, test signing keys, the calling services' keys and an app on a recording
dispatcher."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["plan"])
KEYS = new_keypair()
CALLERS = {name: new_keypair(f"{name}-svc")
           for name in ("admin", "listing", "application", "builder", "screening", "assessment", "analytics")}
TRUSTED = json.dumps({name: k.public_pem for name, k in CALLERS.items()})
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["plan"],
    PLAN_DATABASE_URL=URLS["plan"],
    PLAN_SERVICE_TRUSTED_KEYS=TRUSTED,
    PLAN_SERVICE_SIGNING_KEY="",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    PLAN_AI_BUDGET_WORKSPACE_INR="5",
    PLAN_AI_BUDGET_PLATFORM_INR="50",
    PLAN_MODEL_PRICES='{"cheap": [1, 1]}',
    PLAN_MODEL_PRICE_DEFAULT="1000,1000",
    PLAN_DB_POOL_SIZE="10",
)

from hirevine_core.auth import issue_service_token  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings()


@pytest.fixture(scope="session")
async def db(settings: Settings) -> AsyncIterator[Database]:
    database = Database(settings.database_url, pool_size=10)
    yield database
    await database.dispose()


@pytest.fixture
def dispatcher() -> RecordingDispatcher:
    return RecordingDispatcher()


@pytest.fixture
def bus(settings: Settings, db: Database, dispatcher: RecordingDispatcher) -> EventBus:
    return EventBus(settings, db, CONSUMERS, dispatcher=dispatcher)


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def svc(caller: str) -> dict[str, str]:
    """Headers for an internal call from `caller` (a fresh service token each time)."""
    s = Settings().model_copy(update={"service_name": caller, "service_signing_key": CALLERS[caller].private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'plan')}"}


def auth(role: str = "manager", workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=uuid.uuid4(), role=role, workspace_id=workspace_id)
    return {"authorization": f"Bearer {tok}"}
