"""A fresh migrated database, local storage in a temp folder, fake neighbour services and the offline model."""

from __future__ import annotations

import json
import os
import tempfile
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["screening"])
KEYS = new_keypair()
APPLICATION_SVC = new_keypair("application-svc")
INTERVIEW_SVC = new_keypair("interview-svc")
STORAGE_DIR = tempfile.mkdtemp(prefix="hv-storage-")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["screening"],
    SCREENING_DATABASE_URL=URLS["screening"],
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    MODEL_PROVIDER="fake",
    STORAGE_BACKEND="local",
    STORAGE_LOCAL_DIR=STORAGE_DIR,
    STORAGE_PUBLIC_URL="http://test",
    STORAGE_SIGNING_SECRET="test-secret",
    SCREENING_SERVICE_TRUSTED_KEYS=json.dumps({"application": APPLICATION_SVC.public_pem,
                                                "interview": INTERVIEW_SVC.public_pem}),
)

from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402

CRITERIA = [
    {"id": "py", "name": "Python", "weight": 5, "must_have": True},
    {"id": "pg", "name": "PostgreSQL", "weight": 4, "must_have": True},
    {"id": "k8s", "name": "Kubernetes", "weight": 2, "must_have": False},
]


class FakeServices:
    def __init__(self) -> None:
        self.criteria_list: list[dict[str, Any]] = CRITERIA

    async def criteria(self, listing_id: uuid.UUID, version: int) -> list[dict[str, Any]]:
        return self.criteria_list

    async def names(self, user_id: uuid.UUID) -> list[str]:
        return ["Priya Raman", "priya.raman"]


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
def services() -> FakeServices:
    return FakeServices()


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus, services: FakeServices
                 ) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus, services)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def auth(role: str, user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role,
                       workspace_id=workspace_id if role == "manager" else None)
    return {"authorization": f"Bearer {tok}"}
