"""A fresh migrated database, fake listing, application and evidence services, a switchable budget gate and the
offline model."""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from hirevine_testing import access_token, create_test_database, new_keypair

URLS = create_test_database(["outcome"])
KEYS = new_keypair()
SERVICE = new_keypair("outcome-svc")
ANALYTICS_SVC = new_keypair("analytics-svc")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=URLS["outcome"],
    OUTCOME_DATABASE_URL=URLS["outcome"],
    OUTCOME_DB_POOL_SIZE="10",
    JWKS_JSON=KEYS.jwks,
    EVENT_DISPATCHER="recording",
    MODEL_PROVIDER="fake",
    LLM_CACHE="false",
    OUTCOME_SERVICE_SIGNING_KEY=SERVICE.private_pem,
    OUTCOME_SERVICE_TRUSTED_KEYS=json.dumps({"analytics": ANALYTICS_SVC.public_pem}),
)

from hirevine_ai.budget import BudgetStatus  # noqa: E402
from hirevine_ai.fake import FakeChatModel  # noqa: E402
from hirevine_core.db import Database  # noqa: E402
from hirevine_events import Envelope, EventBus  # noqa: E402
from hirevine_events.consumers import handle  # noqa: E402
from hirevine_events.dispatcher import RecordingDispatcher  # noqa: E402
from hirevine_pipeline.definition import NODE_LABELS  # noqa: E402

from app.config import Settings  # noqa: E402
from app.events.consumers import CONSUMERS  # noqa: E402
from app.main import build_app  # noqa: E402


def definition(nodes: tuple[str, ...] = ("resume_analysis", "online_assessment", "ai_interview")) -> dict[str, Any]:
    weights = {"resume_analysis": 25, "take_home": 25, "online_assessment": 20, "ai_interview": 30}
    out: list[dict[str, Any]] = []
    for n in nodes:
        node: dict[str, Any] = {"type": n, "weight": weights[n], "threshold": 60}
        if n == "resume_analysis":
            node["criteria"] = [{"id": "py", "name": "Python", "weight": 5}]
        out.append(node)
    out.append({"type": "outcome"})
    return {"schema_version": 1, "nodes": out}


class FakeServices:
    """A listing and its candidates' runs. `add_candidate` takes {node_type: (status, score)}."""

    def __init__(self) -> None:
        self.listings: dict[uuid.UUID, dict[str, Any]] = {}
        self.rows: dict[uuid.UUID, list[dict[str, Any]]] = {}
        self.items: dict[str, list[dict[str, Any]]] = {}
        self.turns: dict[str, list[dict[str, Any]]] = {}
        self.evidence_calls: list[tuple[str, list[str]]] = []

    def add_listing(self, workspace_id: uuid.UUID, nodes: tuple[str, ...] = ("resume_analysis", "online_assessment",
                                                                             "ai_interview"),
                    title: str = "Backend engineer, payments") -> uuid.UUID:
        lid = uuid.uuid4()
        self.listings[lid] = {"id": str(lid), "workspace_id": str(workspace_id), "title": title, "company": "Acme",
                              "status": "closed", "current_version": 1, "version": 1, "definition": definition(nodes)}
        self.rows[lid] = []
        return lid

    def add_candidate(self, listing_id: uuid.UUID, name: str, runs: dict[str, tuple[str, float | None]],
                      status: str = "active", strong: bool = True) -> str:
        app_id = uuid.uuid4()
        stages = [{"node_type": n, "status": st, "score": sc} for n, (st, sc) in runs.items()]
        resume = runs.get("resume_analysis", ("", None))[1]
        self.rows[listing_id].append({"application_id": str(app_id), "candidate_id": str(uuid.uuid4()),
                                      "candidate_name": name, "status": status,
                                      "candidate_email": f"{name.split()[0].lower()}@example.com",
                                      "applied_at": "2026-12-18T09:00:00+00:00", "pipeline_version": 1,
                                      "resume_score": resume, "stages": stages})
        self.items[str(app_id)] = [
            {"ref": "rs:py", "node_type": "resume_analysis", "name": "Python", "strength": "strong" if strong else
             "weak", "level": "Strong (3 of 4)", "note": "Built services in Python.",
             "quotes": ["Built the payments ledger in Python"]},
            {"ref": "oa:sql", "node_type": "online_assessment", "name": "SQL", "strength": "none",
             "level": "0% across 2 questions", "note": "", "quotes": []},
        ]
        return str(app_id)

    def candidate_id(self, listing_id: uuid.UUID, app_id: str) -> uuid.UUID:
        return uuid.UUID(next(r["candidate_id"] for r in self.rows[listing_id] if r["application_id"] == app_id))

    async def listing(self, listing_id: uuid.UUID, version: int | None = None) -> dict[str, Any]:
        return self.listings[listing_id]

    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> list[dict[str, Any]]:
        if self.listings[listing_id]["workspace_id"] != str(workspace_id):
            return []
        return self.rows[listing_id]

    async def record(self, application_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        listing_id, row = next((lid, r) for lid, rows in self.rows.items() for r in rows
                               if r["application_id"] == str(application_id))
        at = "2026-12-20T09:00:00+00:00"
        stages = [{**s, "label": NODE_LABELS[s["node_type"]], "scored_at": at, "created_at": at,
                   "recommendation": "advance"} for s in row["stages"]]
        note = f"Ask {row['candidate_name'].split()[0]} about the March incident."
        return {**row, "listing_title": self.listings[listing_id]["title"], "stages": stages, "current": stages[-1],
                "fields": {"current_ctc_lpa": "28", "expected_ctc_lpa": "34", "notice_period_days": 30,
                           "current_city": "Pune"},
                "history": [{"node_type": "resume_analysis", "to_status": "advanced", "actor": "manager",
                             "note": note, "at": at}]}

    async def transcript(self, application_id: uuid.UUID) -> list[dict[str, Any]]:
        return self.turns.get(str(application_id), [])

    async def evidence(self, application_id: uuid.UUID, node_types: list[str]) -> list[dict[str, Any]]:
        self.evidence_calls.append((str(application_id), node_types))
        return [i for i in self.items.get(str(application_id), []) if i["node_type"] in node_types]


class Gate:
    def __init__(self) -> None:
        self.allowed = True

    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
        return BudgetStatus(True) if self.allowed else BudgetStatus(False, "workspace", "tomorrow")


@pytest.fixture(autouse=True)
def _reset_fake() -> None:
    FakeChatModel.reset()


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
async def client(settings: Settings, db: Database, bus: EventBus, services: FakeServices,
                 gate: Gate) -> AsyncIterator[AsyncClient]:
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


async def deliver(db: Database, name: str, type: str, data: dict[str, Any], workspace_id: uuid.UUID | None,
                  source: str = "application") -> bool:
    env = Envelope.new(type=type, source=source, subject=data.get("listing_id") or data.get("user_id"),
                       data=data, workspace_id=workspace_id)
    return await handle(db, consumer(name), env)
