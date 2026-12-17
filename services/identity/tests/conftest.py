from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import create_test_database, new_keypair

URLS = create_test_database(["identity"])
KEYS = new_keypair("test-1")
APPLICATION_SVC = new_keypair("application-svc")
LISTING_SVC = new_keypair("listing-svc")
ADMIN_SVC = new_keypair("admin-svc")
os.environ.update(APP_ENV="test", DATABASE_URL=URLS["identity"], IDENTITY_DATABASE_URL=URLS["identity"],
                  EVENT_DISPATCHER="recording", IDENTITY_JWT_PRIVATE_KEY=KEYS.private_pem, IDENTITY_JWT_KID=KEYS.kid,
                  IDENTITY_SERVICE_TRUSTED_KEYS=json.dumps({"application": APPLICATION_SVC.public_pem,
                                                            "listing": LISTING_SVC.public_pem,
                                                            "admin": ADMIN_SVC.public_pem}))

from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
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


def make_client(settings: Settings, db: Database, dispatcher: RecordingDispatcher) -> AsyncClient:
    app = build_app(settings, db, EventBus(settings, db, dispatcher=dispatcher))
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.fixture
async def client(settings: Settings, db: Database, dispatcher: RecordingDispatcher) -> AsyncIterator[AsyncClient]:
    async with make_client(settings, db, dispatcher) as c:
        yield c
