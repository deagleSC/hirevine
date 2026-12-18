"""A fresh migrated database, a fake listing service, a switchable budget gate and the offline model."""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["assessment"])
KEYS = new_keypair()
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["assessment"],
    ASSESSMENT_DATABASE_URL=URLS["assessment"],
    ASSESSMENT_DB_POOL_SIZE="10",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    MODEL_PROVIDER="fake",
    LLM_CACHE="false",
)

from hirevine_ai.budget import BudgetStatus  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import Envelope, EventBus  # noqa: E402
from hirevine_events.consumers import handle  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402

JD = "We build hiring software in Python and PostgreSQL, deployed on Kubernetes. You will design APIs."


def definition(question_count: int = 10, mcq_share: int = 70, time_limit_minutes: int = 30,
               with_oa: bool = True) -> dict[str, Any]:
    nodes: list[dict[str, Any]] = [{"type": "resume_analysis", "criteria": [
        {"id": "py", "name": "Python", "weight": 5, "must_have": True},
        {"id": "pg", "name": "PostgreSQL", "weight": 4, "must_have": True},
        {"id": "k8s", "name": "Kubernetes", "weight": 2, "must_have": False}]}]
    if with_oa:
        nodes.append({"type": "online_assessment", "question_count": question_count, "mcq_share": mcq_share,
                      "time_limit_minutes": time_limit_minutes, "difficulty": "mixed", "window_days": 3,
                      "threshold": 60, "weight": 20, "auto_advance": False})
    nodes.append({"type": "outcome"})
    return {"schema_version": 1, "nodes": nodes}


class FakeServices:
    def __init__(self) -> None:
        self.listings: dict[uuid.UUID, dict[str, Any]] = {}
        self.calls = 0

    def add(self, workspace_id: uuid.UUID, **kw: Any) -> uuid.UUID:
        listing_id = uuid.uuid4()
        self.listings[listing_id] = {"id": str(listing_id), "workspace_id": str(workspace_id),
                                     "title": "Backend engineer", "company": "Acme", "description": JD,
                                     "status": "published", "current_version": 1, "version": 1,
                                     "definition": definition(**kw)}
        return listing_id

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        self.calls += 1
        return self.listings[listing_id]


class Gate:
    def __init__(self) -> None:
        self.allowed = True

    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
        return BudgetStatus(True) if self.allowed else BudgetStatus(False, "workspace", "tomorrow")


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
def services() -> FakeServices:
    return FakeServices()


@pytest.fixture
def gate() -> Gate:
    return Gate()


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus, services: FakeServices, gate: Gate
                 ) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus, services, gate)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.app = app  # type: ignore[attr-defined]
        yield c


def auth(role: str, user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role,
                       workspace_id=workspace_id if role == "manager" else None)
    return {"authorization": f"Bearer {tok}"}


def consumer(name: str):  # type: ignore[no-untyped-def]
    return next(c for c in CONSUMERS if c.name == name)


async def deliver(db: Database, name: str, type: str, data: dict[str, Any], workspace_id: uuid.UUID,
                  source: str = "application") -> bool:
    env = Envelope.new(type=type, source=source, subject=data.get("stage_run_id") or data.get("listing_id"),
                       data=data, workspace_id=workspace_id)
    return await handle(db, consumer(name), env)
