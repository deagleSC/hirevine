"""A fresh migrated database, test keys, fake neighbour services and an app on a recording dispatcher."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["application"])
KEYS = new_keypair()
BUILDER_SVC = new_keypair("builder-svc")
OUTCOME_SVC = new_keypair("outcome-svc")
TRUSTED = json.dumps({"builder": BUILDER_SVC.public_pem, "outcome": OUTCOME_SVC.public_pem})
os.environ.update(
    APPLICATION_SERVICE_TRUSTED_KEYS=TRUSTED,
    SERVICE_TRUSTED_KEYS=TRUSTED,
    APP_ENV="test",
    DATABASE_URL=URLS["application"],
    APPLICATION_DATABASE_URL=URLS["application"],
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    APPLICATION_PLAN_URL="",
    APPLICATION_APPLICANT_CAP="3",
    APPLICATION_APPLIES_PER_HOUR="5",
)

from hirevine_core.auth import issue_service_token  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402
from hirevine_pipeline import default_pipeline  # noqa: E402

from app.config import Settings  # noqa: E402
from app.domain.clients import ListingInfo, ResumeInfo, UserInfo  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


@dataclass
class FakeServices:
    listings: dict[uuid.UUID, ListingInfo] = field(default_factory=dict)
    resumes: dict[uuid.UUID, ResumeInfo] = field(default_factory=dict)
    # None: no plan service (the stub counts). Otherwise the plan's answers: places left per listing.
    plan_places: dict[uuid.UUID, int] | None = None
    admitted: set[tuple[uuid.UUID, uuid.UUID]] = field(default_factory=set)
    released: list[tuple[uuid.UUID, uuid.UUID]] = field(default_factory=list)

    def add_listing(self, *, status: str = "published", auto_advance: bool = False, threshold: int = 60,
                    workspace_id: uuid.UUID | None = None, drop: tuple[str, ...] = ()) -> ListingInfo:
        defn: dict[str, Any] = default_pipeline().model_dump(mode="json")
        defn["nodes"] = [n for n in defn["nodes"] if n["type"] not in drop]
        defn["nodes"][0]["auto_advance"] = auto_advance
        defn["nodes"][0]["threshold"] = threshold
        info = ListingInfo(id=uuid.uuid4(), workspace_id=workspace_id or uuid.uuid4(), title="Backend engineer",
                           company="Acme", status=status, version=1, definition=defn)
        self.listings[info.id] = info
        return info

    def add_resume(self, candidate_id: uuid.UUID, status: str = "ready") -> ResumeInfo:
        info = ResumeInfo(id=uuid.uuid4(), candidate_id=candidate_id, status=status,
                          reason=None if status == "ready" else "The PDF is password-protected.")
        self.resumes[info.id] = info
        return info

    async def listing(self, listing_id: uuid.UUID) -> ListingInfo | None:
        return self.listings.get(listing_id)

    async def resume(self, resume_id: uuid.UUID, candidate_id: uuid.UUID) -> ResumeInfo | None:
        r = self.resumes.get(resume_id)
        return r if r and r.candidate_id == candidate_id else None

    async def user(self, user_id: uuid.UUID) -> UserInfo | None:
        return UserInfo(display_name="Asha Rao", email="asha@example.com")

    async def admit(self, listing: ListingInfo, candidate_id: uuid.UUID) -> bool | None:
        if self.plan_places is None:
            return None
        key = (listing.id, candidate_id)
        if key in self.admitted:
            return True
        if self.plan_places.get(listing.id, 0) <= 0:
            return False
        self.plan_places[listing.id] -= 1
        self.admitted.add(key)
        return True

    async def release(self, listing: ListingInfo, candidate_id: uuid.UUID) -> None:
        self.released.append((listing.id, candidate_id))
        self.admitted.discard((listing.id, candidate_id))
        if self.plan_places is not None:
            self.plan_places[listing.id] = self.plan_places.get(listing.id, 0) + 1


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


def builder_token(settings: Settings) -> dict[str, str]:
    s = settings.model_copy(update={"service_name": "builder", "service_signing_key": BUILDER_SVC.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'application')}"}


def outcome_token(settings: Settings) -> dict[str, str]:
    s = settings.model_copy(update={"service_name": "outcome", "service_signing_key": OUTCOME_SVC.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'application')}"}
