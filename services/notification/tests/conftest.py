from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["notification"])
KEYS = new_keypair()
os.environ.update(APP_ENV="test", DATABASE_URL=URLS["notification"], NOTIFICATION_DATABASE_URL=URLS["notification"],
                  JWKS_JSON=KEYS.jwks, EVENT_DISPATCHER="recording", NOTIFICATION_STREAM_POLL_SECONDS="0.05",
                  NOTIFICATION_STREAM_MAX_SECONDS="1")

from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


class FakeListings:
    async def title(self, listing_id: uuid.UUID) -> str:
        return "Backend engineer"


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings()


@pytest.fixture(scope="session")
async def db(settings: Settings) -> AsyncIterator[Database]:
    database = Database(settings.database_url)
    yield database
    await database.dispose()


@pytest.fixture
async def client(settings: Settings, db: Database) -> AsyncIterator[AsyncClient]:
    bus = EventBus(settings, db, CONSUMERS, dispatcher=RecordingDispatcher())
    app = build_app(settings, db, bus, FakeListings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def auth(role: str, user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role,
                       workspace_id=workspace_id if role == "manager" else None)
    return {"authorization": f"Bearer {tok}"}
