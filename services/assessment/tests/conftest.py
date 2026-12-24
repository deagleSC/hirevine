"""A fresh migrated database, a fake listing service, a fake GitHub, local storage, a switchable budget gate and
the offline model."""

from __future__ import annotations

import io
import json
import os
import tarfile
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["assessment"])
KEYS = new_keypair()
OUTCOME_SVC = new_keypair("outcome-svc")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["assessment"],
    ASSESSMENT_DATABASE_URL=URLS["assessment"],
    ASSESSMENT_DB_POOL_SIZE="10",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    MODEL_PROVIDER="fake",
    LLM_CACHE="false",
    ASSESSMENT_SERVICE_TRUSTED_KEYS=json.dumps({"outcome": OUTCOME_SVC.public_pem}),
)

from hirevine_ai.budget import BudgetStatus  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import Envelope, EventBus  # noqa: E402
from hirevine_events.consumers import handle  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402
from hirevine_storage import LocalStorage  # noqa: E402

from app.config import Settings  # noqa: E402
from app.domain.github import RepoInfo, Unavailable  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402

JD = "We build hiring software in Python and PostgreSQL, deployed on Kubernetes. You will design APIs."


TAKEHOME = {
    "type": "take_home", "threshold": 60, "weight": 25, "auto_advance": False, "deadline_days": 5, "effort_hours": 4,
    "submission_types": ["github", "document"],
    "brief": "Build a small REST API in Python that stores job applications in PostgreSQL, with tests.",
    "rubric": [
        {"id": "api", "name": "REST API design", "weight": 4, "description": "Endpoints, status codes and validation"},
        {"id": "db", "name": "PostgreSQL schema", "weight": 3, "description": "Tables, keys and migrations"},
        {"id": "tests", "name": "Automated tests", "weight": 3, "description": "Tests that cover the endpoints"},
    ],
}


def definition(question_count: int = 10, mcq_share: int = 70, time_limit_minutes: int = 30,
               with_oa: bool = True, with_takehome: bool = False, **takehome: Any) -> dict[str, Any]:
    nodes: list[dict[str, Any]] = [{"type": "resume_analysis", "criteria": [
        {"id": "py", "name": "Python", "weight": 5, "must_have": True},
        {"id": "pg", "name": "PostgreSQL", "weight": 4, "must_have": True},
        {"id": "k8s", "name": "Kubernetes", "weight": 2, "must_have": False}]}]
    if with_takehome:
        nodes.append(TAKEHOME | takehome)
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


class FakeGitHub:
    """Repositories by "owner/name": public or private, a size, and commits (sha -> files). The newest commit
    is the head; a push adds one."""

    def __init__(self) -> None:
        self.repos: dict[str, dict[str, Any]] = {}
        self.down = False
        self.downloads: list[str] = []

    def add(self, full: str, files: dict[str, str | bytes], *, private: bool = False, size_kb: int = 120) -> str:
        sha = uuid.uuid4().hex + uuid.uuid4().hex[:8]
        self.repos[full.lower()] = {"full": full, "private": private, "size_kb": size_kb, "commits": [(sha, files)]}
        return sha

    def push(self, full: str, files: dict[str, str | bytes]) -> str:
        sha = uuid.uuid4().hex + uuid.uuid4().hex[:8]
        self.repos[full.lower()]["commits"].append((sha, files))
        return sha

    async def repo(self, owner: str, name: str) -> RepoInfo | None:
        if self.down:
            raise Unavailable("down")
        r = self.repos.get(f"{owner}/{name}".lower())
        if r is None or r["private"]:  # GitHub hides private repositories from anonymous callers
            return None
        return RepoInfo(full_name=r["full"], private=False, size_kb=r["size_kb"], default_branch="main",
                        html_url=f"https://github.com/{r['full']}")

    async def head(self, owner: str, name: str, branch: str) -> str | None:
        commits = self.repos[f"{owner}/{name}".lower()]["commits"]
        return commits[-1][0] if commits and commits[-1][1] else None

    async def tarball(self, owner: str, name: str, sha: str, max_bytes: int) -> bytes:
        if self.down:
            raise Unavailable("down")
        self.downloads.append(sha)
        files = dict(self.repos[f"{owner}/{name}".lower()]["commits"])[sha]
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as tar:
            for path, content in files.items():
                data = content.encode() if isinstance(content, str) else content
                info = tarfile.TarInfo(f"{name}-{sha[:7]}/{path}")
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
        return buf.getvalue()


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
def github() -> FakeGitHub:
    return FakeGitHub()


@pytest.fixture
def storage(tmp_path: Any) -> LocalStorage:
    return LocalStorage(tmp_path / "storage", "", "/v1/assessment/takehomes/uploads", "test-secret")


@pytest.fixture
async def client(settings: Settings, db: Database, bus: EventBus, services: FakeServices, gate: Gate,
                 github: FakeGitHub, storage: LocalStorage) -> AsyncIterator[AsyncClient]:
    app = build_app(settings, db, bus, services, gate, github, storage)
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


def outcome_token(settings: Settings) -> dict[str, str]:
    from hirevine_core.auth import issue_service_token

    s = settings.model_copy(update={"service_name": "outcome", "service_signing_key": OUTCOME_SVC.private_pem})
    return {"authorization": f"Bearer {issue_service_token(s, 'assessment')}"}
