"""A fresh migrated database, fake listing and screening services, a switchable budget gate and the offline
model."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["interview"])
KEYS = new_keypair()
SERVICE = new_keypair("interview-svc")
OUTCOME_SVC = new_keypair("outcome-svc")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["interview"],
    INTERVIEW_DATABASE_URL=URLS["interview"],
    INTERVIEW_DB_POOL_SIZE="10",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    MODEL_PROVIDER="fake",
    LLM_CACHE="false",
    INTERVIEW_SERVICE_SIGNING_KEY=SERVICE.private_pem,
    INTERVIEW_SERVICE_TRUSTED_KEYS=json.dumps({"outcome": OUTCOME_SVC.public_pem}),
)

from hirevine_ai.budget import BudgetStatus  # noqa: E402
from hirevine_ai.fake import FakeChatModel  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import Envelope, EventBus  # noqa: E402
from hirevine_events.consumers import handle  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402

JD = "We build payments software in Python and PostgreSQL on AWS. You will design APIs and own reliability."

RESUME_CHUNKS = [
    "Built the payments ledger service in Python with FastAPI and PostgreSQL, 2M transactions a day",
    "Designed idempotent REST APIs for refunds and reconciliation used by 40 merchants",
    "Ran services on AWS ECS with Terraform; on-call for payment outages",
    "Mentored two junior engineers and ran weekly design reviews",
]


def definition(duration: int = 20, focus: list[str] | None = None, context: str = "",
               with_interview: bool = True) -> dict[str, Any]:
    nodes: list[dict[str, Any]] = [{"type": "resume_analysis", "criteria": [
        {"id": "py", "name": "Python", "weight": 5, "must_have": True},
        {"id": "pg", "name": "PostgreSQL", "weight": 4, "must_have": True},
        {"id": "aws", "name": "AWS", "weight": 2, "must_have": False}]}]
    if with_interview:
        nodes.append({"type": "ai_interview", "threshold": 60, "weight": 30, "auto_advance": False,
                      "duration_minutes": duration,
                      "focus_areas": focus if focus is not None else ["API design", "Payments reliability"],
                      "context": context})
    nodes.append({"type": "outcome"})
    return {"schema_version": 1, "nodes": nodes}


class FakeServices:
    def __init__(self) -> None:
        self.listings: dict[uuid.UUID, dict[str, Any]] = {}
        self.searches: list[dict[str, Any]] = []
        self.screening_down = False

    def add(self, workspace_id: uuid.UUID, **kw: Any) -> uuid.UUID:
        listing_id = uuid.uuid4()
        self.listings[listing_id] = {"id": str(listing_id), "workspace_id": str(workspace_id),
                                     "title": "Backend engineer, payments", "company": "Acme", "description": JD,
                                     "status": "published", "current_version": 1, "version": 1,
                                     "definition": definition(**kw)}
        return listing_id

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        return self.listings[listing_id]

    async def evidence(self, application_id: uuid.UUID) -> dict[str, Any] | None:
        if self.screening_down:
            return None
        return {"application_id": str(application_id), "status": "scored", "score": 70, "summary": "",
                "profile": None, "flags": [],
                "criteria": [{"criterion_id": "py", "name": "Python", "score": 4, "verified": True},
                             {"criterion_id": "pg", "name": "PostgreSQL", "score": 3, "verified": True},
                             {"criterion_id": "aws", "name": "AWS", "score": 1, "verified": False}]}

    async def resume_search(self, application_id: uuid.UUID, queries: list[str], k: int = 2,
                            exclude: list[int] | None = None) -> list[dict[str, Any]]:
        self.searches.append({"queries": queries, "exclude": exclude or []})
        if self.screening_down:
            return []
        from hirevine_ai.retrieval import hybrid

        found, seen = [], set(exclude or [])
        for q in queries:
            for h in hybrid(q, RESUME_CHUNKS, k=k):
                if h.index not in seen:
                    seen.add(h.index)
                    found.append({"idx": h.index, "text": RESUME_CHUNKS[h.index], "start_line": h.index + 1,
                                  "end_line": h.index + 1, "score": h.score, "semantic": None, "query": 0})
        return found


class Gate:
    def __init__(self) -> None:
        self.allowed = True

    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
        return BudgetStatus(True) if self.allowed else BudgetStatus(False, "workspace", "tomorrow")


VOICE = {"livekit_url": "wss://hirevine-test.livekit.cloud", "livekit_api_key": "APItest",
         "livekit_api_secret": "secret-for-tests-only-0123456789abcdef"}


@pytest.fixture(autouse=True)
def _reset_fake() -> None:
    FakeChatModel.reset()


@pytest.fixture(scope="session")
def base_settings() -> Settings:
    return Settings()


@pytest.fixture
def settings(base_settings: Settings) -> Settings:
    return base_settings


@pytest.fixture(scope="session")
async def db(base_settings: Settings) -> AsyncIterator[Database]:
    database = Database(base_settings.database_url, pool_size=10)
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


async def _client(settings: Settings, db: Database, bus: EventBus, services: FakeServices,
                  gate: Gate) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus, services, gate)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.app = app  # type: ignore[attr-defined]
        yield c


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus, services: FakeServices,
                 gate: Gate) -> AsyncIterator[AsyncClient]:
    async for c in _client(settings, db, bus, services, gate):
        yield c


@pytest.fixture
async def voice_client(base_settings: Settings, db: Database, bus: EventBus, services: FakeServices,
                       gate: Gate) -> AsyncIterator[AsyncClient]:
    async for c in _client(base_settings.model_copy(update=VOICE), db, bus, services, gate):
        yield c


def auth(role: str, user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None) -> dict[str, str]:
    tok = access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role,
                       workspace_id=workspace_id if role == "manager" else None)
    return {"authorization": f"Bearer {tok}"}


def consumer(name: str):  # type: ignore[no-untyped-def]
    return next(c for c in CONSUMERS if c.name == name)


async def deliver(db: Database, name: str, type: str, data: dict[str, Any], workspace_id: uuid.UUID | None,
                  source: str = "application") -> bool:
    subject = data.get("stage_run_id") or data.get("application_id") or data.get("user_id")
    env = Envelope.new(type=type, source=source, subject=subject,
                       data=data, workspace_id=workspace_id)
    return await handle(db, consumer(name), env)


def outcome_token(settings: Settings) -> dict[str, str]:
    from hirevine_core.auth import issue_service_token

    s = settings.model_copy(update={"service_name": "outcome", "service_signing_key": OUTCOME_SVC.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'interview')}"}
