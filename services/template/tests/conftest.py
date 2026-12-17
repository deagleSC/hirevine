"""A fresh migrated database, test signing keys and an app wired to a recording dispatcher."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["template"])
KEYS = new_keypair()
ADMIN_SVC = new_keypair("admin-svc")
BUILDER_SVC = new_keypair("builder-svc")
TRUSTED = json.dumps({"admin": ADMIN_SVC.public_pem})
# Both spellings: the prefixed one (as in the local .env) wins, so tests must set it too.
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["template"],
    TEMPLATE_DATABASE_URL=URLS["template"],
    TEMPLATE_SERVICE_TRUSTED_KEYS=TRUSTED,
    TEMPLATE_SERVICE_SIGNING_KEY="",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    SERVICE_TRUSTED_KEYS=TRUSTED,
)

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
    database = Database(settings.database_url)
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


def token(role: str = "manager", workspace_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None) -> str:
    return access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role,
                        workspace_id=workspace_id if role != "candidate" else None)


def auth(role: str = "manager", workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    return {"authorization": f"Bearer {token(role, workspace_id or uuid.uuid4())}"}
