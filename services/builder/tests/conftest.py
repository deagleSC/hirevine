"""A fresh migrated database, test signing keys, an in-memory listing service and an app wired to a
recording dispatcher. The model is the fake one with the offline responders."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["builder"])
KEYS = new_keypair()
LISTING_SVC = new_keypair("listing-svc")
TRUSTED = json.dumps({"listing": LISTING_SVC.public_pem})
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["builder"],
    BUILDER_DATABASE_URL=URLS["builder"],
    BUILDER_SERVICE_TRUSTED_KEYS=TRUSTED,
    BUILDER_SERVICE_SIGNING_KEY="",
    BUILDER_TURNS_PER_MINUTE="4",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    SERVICE_TRUSTED_KEYS=TRUSTED,
    MODEL_PROVIDER="fake",
)

from pydantic import TypeAdapter  # noqa: E402

from hirevine_ai.fake import FakeChatModel  # noqa: E402
from hirevine_core.auth import issue_service_token  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import EventBus  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402
from hirevine_pipeline import PatchError, PipelineDefinition, apply_patch  # noqa: E402
from hirevine_pipeline.patches import Operation  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402
from app.tools import ToolError  # noqa: E402

_ops = TypeAdapter(list[Operation])


class FakeListing:
    """The listing service's internal API, in memory, with the same rules (version check, once per patch)."""

    def __init__(self) -> None:
        self.listings: dict[uuid.UUID, dict[str, Any]] = {}
        self.by_thread: dict[str, uuid.UUID] = {}
        self.patches: dict[str, int] = {}
        self.before: dict[uuid.UUID, Any] = {}
        self.down = False
        self.calls: list[str] = []

    def _check(self) -> None:
        if self.down:
            raise httpx.ConnectError("listing is down")

    async def create(self, body: dict[str, Any]) -> dict[str, Any]:
        self._check()
        self.calls.append("create")
        if body["thread_id"] in self.by_thread:
            lid = self.by_thread[body["thread_id"]]
        else:
            lid = uuid.uuid4()
            self.by_thread[body["thread_id"]] = lid
            self.listings[lid] = {"id": str(lid), "workspace_id": body["workspace_id"], "title": body["title"],
                                  "description": body["description"], "status": "draft", "current_version": 1,
                                  "definition": body["definition"], "policy_flags": body["policy_flags"]}
        listing = self.listings[lid]
        return {**listing, "can_publish": not listing["policy_flags"]}

    async def get(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        self._check()
        listing = self.listings.get(listing_id)
        if listing is None or listing["workspace_id"] != str(workspace_id):
            raise ToolError(404, "not_found", "No such listing")
        return listing

    async def apply(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
        self._check()
        listing = await self.get(listing_id, uuid.UUID(body["workspace_id"]))
        if body["patch_id"] in self.patches:
            return {"listing_id": str(listing_id), "version": self.patches[body["patch_id"]], "applied": False,
                    "changes": body["changes"], "diff": []}
        if body["base_version"] != listing["current_version"]:
            raise ToolError(409, "version_conflict", "The pipeline changed since this change was proposed")
        try:
            res = apply_patch(PipelineDefinition.model_validate(listing["definition"]),
                              _ops.validate_python(body["operations"]))
        except PatchError as exc:
            raise ToolError(422, "patch_invalid", "This change can't be applied", str(exc)) from exc
        self.before[listing_id] = listing["definition"]
        listing["definition"] = res.definition.model_dump(mode="json")
        listing["current_version"] += 1
        self.patches[body["patch_id"]] = listing["current_version"]
        return {"listing_id": str(listing_id), "version": listing["current_version"], "applied": True,
                "changes": body["changes"], "diff": [d.model_dump(mode="json") for d in res.diff]}

    async def undo(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
        self._check()
        listing = await self.get(listing_id, uuid.UUID(body["workspace_id"]))
        if body["version"] != listing["current_version"]:
            raise ToolError(409, "version_conflict", "The pipeline has changed since")
        listing["definition"] = self.before[listing_id]
        listing["current_version"] += 1
        return {"listing_id": str(listing_id), "version": listing["current_version"], "applied": True,
                "changes": [f"Undo version {body['version']}"], "diff": []}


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
def listing() -> FakeListing:
    return FakeListing()


@pytest.fixture(autouse=True)
def _fake_model() -> None:
    FakeChatModel.reset()


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus, listing: FakeListing) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus, listing)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def auth(workspace_id: uuid.UUID | None = None, role: str = "manager") -> dict[str, str]:
    tok = access_token(KEYS, user_id=uuid.uuid4(), role=role,
                       workspace_id=(workspace_id or uuid.uuid4()) if role != "candidate" else None)
    return {"authorization": f"Bearer {tok}"}


def service_token(settings: Settings, key=LISTING_SVC, name: str = "listing") -> dict[str, str]:
    s = settings.model_copy(update={"service_name": name, "service_signing_key": key.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'builder')}"}


def chunks(body: str) -> list[Any]:
    """The JSON chunks of an AI SDK UI message stream; the final [DONE] as the string."""
    out: list[Any] = []
    for event in body.split("\n\n"):
        if event.startswith("data: "):
            raw = event[len("data: "):]
            out.append(raw if raw == "[DONE]" else json.loads(raw))
    return out
