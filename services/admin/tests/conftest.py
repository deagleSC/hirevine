"""A fresh migrated database, test keys, a fake of the services the admin API calls, and an app on a
recording dispatcher."""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient, ConnectError, MockTransport, Request, Response

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["admin"])
KEYS = new_keypair()
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["admin"],
    ADMIN_DATABASE_URL=URLS["admin"],
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    ADMIN_JOB_SERVICES="listing=http://listing,plan=http://plan",
    ADMIN_VENDOR_VERCEL_TOKEN="vercel-key",
    ADMIN_VENDOR_INNGEST_API_KEY="inngest-key",
)

from hirevine_core.db import Database  # noqa: E402
from hirevine_core.errors import Problem  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402

from app.config import Settings  # noqa: E402
from app.domain.vendors import Vendors  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


class FakeDownstream:
    """Answers by (service, method, path prefix); records every call."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str, Any]] = []
        self.answers: dict[tuple[str, str, str], Any] = {}

    def on(self, service: str, method: str, path: str, answer: Any) -> None:
        self.answers[(service, method, path)] = answer

    async def call(self, service: str, method: str, path: str, json: Any = None, **kw: Any) -> Any:
        self.calls.append((service, method, path, json))
        for (s, m, p), answer in sorted(self.answers.items(), key=lambda kv: -len(kv[0][2])):
            if s == service and m == method and path.startswith(p):
                if isinstance(answer, Problem):
                    raise answer
                return answer(path, json) if callable(answer) else answer
        raise Problem(503, f"{service}_unavailable", "not faked")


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
def down() -> FakeDownstream:
    return FakeDownstream()


class FakeWeb(MockTransport):
    """The vendors, by the start of the address. Anything not set up refuses the connection."""

    def __init__(self) -> None:
        self.answers: dict[str, Any] = {}
        self.calls: list[Request] = []
        super().__init__(self._answer)

    def _answer(self, request: Request) -> Response:
        self.calls.append(request)
        for start, answer in self.answers.items():
            if str(request.url).startswith(start):
                return Response(answer) if isinstance(answer, int) else Response(200, json=answer)
        raise ConnectError("not faked")


@pytest.fixture
def web() -> FakeWeb:
    return FakeWeb()


@pytest.fixture
async def client(settings: Settings, db: Database, dispatcher: RecordingDispatcher, down: FakeDownstream,
                 web: FakeWeb) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, EventBus(settings, db, CONSUMERS, dispatcher=dispatcher),
                    down, Vendors(settings, web))  # type: ignore[arg-type]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def auth(role: str = "admin", user_id: uuid.UUID | None = None, workspace_id: uuid.UUID | None = None
         ) -> dict[str, str]:
    tok = access_token(KEYS, user_id=user_id or uuid.uuid4(), role=role, workspace_id=workspace_id)
    return {"authorization": f"Bearer {tok}"}
