"""The read-only pipeline assistant: names stay out of the model, the reply links candidates, and the
offline rules answer the common questions."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient

from hirevine_ai.fake import FakeChatModel
from hirevine_pipeline import default_pipeline

from app.assistant.answer import PipelineAnswer
from app.assistant.snapshot import Snapshot
from tests.conftest import FakeListing, auth, chunks


def run(node: str, status: str, score: float | None = None, threshold: float | None = 60,
        recommendation: str | None = None) -> dict[str, Any]:
    return {"id": str(uuid.uuid4()), "node_type": node, "status": status, "score": score, "threshold": threshold,
            "recommendation": recommendation, "overridden_at": None, "ai_score": score, "deadline": None,
            "label": node, "extendable": False, "extensions": 0, "created_at": "2026-12-20T00:00:00Z"}


def row(name: str, email: str, applied: str, stages: list[dict[str, Any]], status: str = "active",
        city: str = "Pune") -> dict[str, Any]:
    return {"application_id": str(uuid.uuid4()), "candidate_name": name, "candidate_email": email, "status": status,
            "applied_at": applied, "current": stages[-1], "stages": stages,
            "fields": {"current_ctc_lpa": 18.5, "expected_ctc_lpa": 24, "notice_period_days": 30,
                       "current_city": city, "willing_to_relocate": True}}


ROWS = [
    row("Cal Candidate", "cal@example.com", "2026-12-18T10:00:00Z",
        [run("resume_analysis", "advanced", 72, recommendation="advance"),
         run("take_home", "scored", 32, recommendation="stop")]),
    row("Asha Rao", "asha@example.com", "2026-12-18T11:00:00Z",
        [run("resume_analysis", "scored", 88, recommendation="advance")]),
    row("Vikram S", "vikram@example.com", "2026-12-19T09:00:00Z", [run("resume_analysis", "failed")]),
    row("Meera Iyer", "meera@example.com", "2026-12-19T12:00:00Z",
        [run("resume_analysis", "scored", 40, recommendation="stop")], status="withdrawn"),
]


class FakeApplications:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self.rows = rows
        self.calls: list[tuple[uuid.UUID, uuid.UUID]] = []

    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        self.calls.append((listing_id, workspace_id))
        return {"listing_id": str(listing_id), "rows": self.rows}


@pytest.fixture
def applications() -> FakeApplications:
    return FakeApplications(ROWS)


@pytest.fixture
async def ask_client(settings, db, bus, listing: FakeListing, applications: FakeApplications):  # type: ignore[no-untyped-def]
    from httpx import ASGITransport

    from app.main import build_app

    app = build_app(settings, db, bus, listing, applications=applications)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def add_listing(listing: FakeListing, ws: uuid.UUID) -> uuid.UUID:
    lid = uuid.uuid4()
    listing.listings[lid] = {"id": str(lid), "workspace_id": str(ws), "title": "Backend engineer", "description": "",
                             "status": "published", "current_version": 1,
                             "definition": default_pipeline().model_dump(mode="json"), "policy_flags": []}
    return lid


async def ask(client: AsyncClient, ws: uuid.UUID, lid: uuid.UUID, text: str,
              history: list[dict[str, str]] | None = None) -> str:
    r = await client.post(f"/v1/builder/listings/{lid}/ask", json={"text": text, "history": history or []},
                          headers=auth(ws))
    assert r.status_code == 200, r.text
    assert r.headers["x-vercel-ai-ui-message-stream"] == "v1"
    stream = chunks(r.text)
    assert not [c for c in stream if isinstance(c, dict) and c["type"] == "error"], stream
    return "".join(c["delta"] for c in stream if isinstance(c, dict) and c["type"] == "text-delta")


async def test_waiting_on_you_links_each_candidate(ask_client: AsyncClient, listing: FakeListing,
                                                   applications: FakeApplications) -> None:
    ws = uuid.uuid4()
    lid = add_listing(listing, ws)
    reply = await ask(ask_client, ws, lid, "Who is waiting on me?")
    assert reply.startswith("3 awaiting your decision")
    for r in ROWS[:3]:
        assert f"[{r['candidate_name']}](/listings/{lid}/candidates/{r['application_id']})" in reply
    assert "Meera" not in reply
    assert applications.calls == [(lid, ws)]


async def test_names_never_reach_the_model(ask_client: AsyncClient, listing: FakeListing) -> None:
    ws = uuid.uuid4()
    lid = add_listing(listing, ws)
    earlier = f"[Asha Rao](/listings/{lid}/candidates/{ROWS[1]['application_id']}) scored 88."
    reply = await ask(ask_client, ws, lid, "Why did Cal score 32? And what about asha@example.com?",
                      history=[{"role": "user", "text": "Tell me about Asha"}, {"role": "assistant", "text": earlier}])
    sent = " ".join(str(m.content) for _, msgs in FakeChatModel.calls for m in msgs)
    for r in ROWS:
        assert r["candidate_name"] not in sent and r["candidate_email"] not in sent
        assert r["candidate_name"].split()[0] not in sent
    assert "C1" in sent and "C2" in sent
    assert "[Cal Candidate](" in reply and "Take-home" in reply


async def test_counts_and_unknown_ids(ask_client: AsyncClient, listing: FakeListing) -> None:
    ws = uuid.uuid4()
    lid = add_listing(listing, ws)
    reply = await ask(ask_client, ws, lid, "Give me a summary")
    assert reply.startswith("3 active candidates (1 withdrawn), 2 awaiting") or "3 active candidates" in reply
    FakeChatModel.script(PipelineAnswer, {"answer": "[[C2]] leads; [[C9]] isn't real. C1 is on the take-home."})
    reply = await ask(ask_client, ws, lid, "Who leads?")
    assert reply.startswith("[Asha Rao](") and "a candidate isn't real" in reply and "[Cal Candidate](" in reply


async def test_another_workspaces_listing_is_not_found(ask_client: AsyncClient, listing: FakeListing) -> None:
    lid = add_listing(listing, uuid.uuid4())
    r = await ask_client.post(f"/v1/builder/listings/{lid}/ask", json={"text": "Who is waiting?"},
                              headers=auth(uuid.uuid4()))
    assert r.status_code == 404
    r = await ask_client.post(f"/v1/builder/listings/{lid}/ask", json={"text": "hi"}, headers=auth(role="candidate"))
    assert r.status_code == 403


def test_first_names_shared_by_two_candidates_stay_as_typed() -> None:
    rows = [row("Asha Rao", "a@x.com", "2026-12-18T10:00:00Z", [run("resume_analysis", "scored", 50)]),
            row("Asha Menon", "b@x.com", "2026-12-18T11:00:00Z", [run("resume_analysis", "scored", 60)])]
    snap = Snapshot.build({"id": str(uuid.uuid4()), "title": "X", "definition": default_pipeline().model_dump()},
                          {"rows": rows})
    assert snap.pseudonymise("Compare Asha Rao with Menon, and Asha") == "Compare C1 with C2, and Asha"
