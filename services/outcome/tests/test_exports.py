"""Exported candidate reports: what's in the file, who may take it, and what hiding names covers."""

from __future__ import annotations

import csv
import io
import uuid
import zipfile
from typing import Any

import pymupdf
import pytest
from httpx import AsyncClient

from hirevine_core.db import Database
from hirevine_events.dispatcher import RecordingDispatcher

from .conftest import FakeServices, auth, deliver
from app.domain.exports import Hider, cell, code_name

SCORES = {"resume_analysis": ("scored", 86.0), "ai_interview": ("scored", 79.0)}


def words(data: bytes) -> str:
    return " ".join(" ".join(p.get_text() for p in pymupdf.open(stream=data, filetype="pdf")).split())


async def export(client: AsyncClient, me: dict[str, str], listing: uuid.UUID, **body: Any) -> dict[str, Any]:
    r = await client.post(f"/v1/outcome/listings/{listing}/exports", json=body, headers=me)
    assert r.status_code == 201, r.text
    return r.json()


async def fetch(client: AsyncClient, me: dict[str, str], export_id: str) -> bytes:
    r = await client.get(f"/v1/outcome/exports/{export_id}/file", headers=me)
    assert r.status_code == 200, r.text
    return r.content


async def test_one_report_is_a_pdf_ready_at_once_and_recorded(
        client: AsyncClient, services: FakeServices, dispatcher: RecordingDispatcher) -> None:
    ws, user = uuid.uuid4(), uuid.uuid4()
    listing, me = services.add_listing(ws), auth("manager", user, ws)
    a = services.add_candidate(listing, "Aarav Kulkarni", SCORES)
    services.turns[a] = [{"speaker": "interviewer", "text": "What broke in March?"}]
    out = await export(client, me, listing, application_ids=[a])
    assert (out["status"], out["filename"]) == ("ready", "aarav-kulkarni-backend-engineer-payments.pdf")
    text = words(await fetch(client, me, out["id"]))
    for expected in ("Aarav Kulkarni", "aarav@example.com", "28 LPA now, 34 LPA expected", "Advanced",
                     "Built the payments ledger in Python", "Ask Aarav about the March incident"):
        assert expected in text
    assert "What broke in March?" not in text  # only when asked for
    [event] = [e for e in dispatcher.sent if e.type == "candidates.exported"]
    assert event.data["actor_id"] == str(user) and event.data["candidates"] == 1
    assert "Aarav" not in str(event.data)

    # Nobody else's: another person on the team, another workspace, another workspace's listing.
    for other in (auth("manager", workspace_id=ws), auth("manager", user, uuid.uuid4())):
        assert (await client.get(f"/v1/outcome/exports/{out['id']}/file", headers=other)).status_code == 404
    r = await client.post(f"/v1/outcome/listings/{listing}/exports", json={"application_ids": [a]},
                          headers=auth("manager", workspace_id=uuid.uuid4()))
    assert r.status_code == 404


async def test_hidden_names_stay_hidden_everywhere(client: AsyncClient, services: FakeServices) -> None:
    ws = uuid.uuid4()
    listing, me = services.add_listing(ws), auth("manager", workspace_id=ws)
    a = services.add_candidate(listing, "Aarav Kulkarni", SCORES)
    services.items[a][0]["quotes"] = ["Kulkarni, A. wrote this, see github.com/aarav"]
    services.turns[a] = [{"speaker": "candidate", "text": "I'm Aarav, call me on +91 98765 43210"}]
    out = await export(client, me, listing, application_ids=[a], transcript=True, hide_names=True)
    text = words(await fetch(client, me, out["id"]))
    assert code_name(a) in text and "[phone hidden]" in text
    for secret in ("Aarav", "Kulkarni", "aarav", "98765", "@example.com"):
        assert secret not in text and secret not in out["filename"]


async def test_several_reports_are_zipped_in_the_background(
        client: AsyncClient, services: FakeServices, db: Database, dispatcher: RecordingDispatcher) -> None:
    ws, user = uuid.uuid4(), uuid.uuid4()
    listing, me = services.add_listing(ws), auth("manager", user, ws)
    people = [services.add_candidate(listing, "Meera Iyer", SCORES) for _ in range(3)]
    out = await export(client, me, listing, application_ids=people[:2])
    assert out["status"] == "preparing"
    assert (await client.get(f"/v1/outcome/exports/{out['id']}/file", headers=me)).status_code == 404
    [event] = [e for e in dispatcher.sent if e.type == "candidates.exported"]
    await deliver(db, "prepare-export", event.type, event.data, ws, source="outcome")
    assert (await client.get(f"/v1/outcome/exports/{out['id']}", headers=me)).json()["status"] == "ready"
    files = zipfile.ZipFile(io.BytesIO(await fetch(client, me, out["id"]))).namelist()
    assert sorted(files) == ["meera-iyer-2.pdf", "meera-iyer.pdf"]
    [ready] = [e for e in dispatcher.sent if e.type == "export.ready"]
    assert ready.data["user_id"] == str(user)

    # A candidate deletes their account: the file goes with them.
    await deliver(db, "erase-outcomes", "user.deleted",
                  {"user_id": str(services.candidate_id(listing, people[0]))}, None, source="identity")
    assert (await client.get(f"/v1/outcome/exports/{out['id']}/file", headers=me)).status_code == 404
    assert (await client.get(f"/v1/outcome/exports/{out['id']}", headers=me)).json()["status"] == "expired"


async def test_a_csv_lists_everyone_with_a_score_per_stage(client: AsyncClient, services: FakeServices) -> None:
    ws = uuid.uuid4()
    listing, me = services.add_listing(ws), auth("manager", workspace_id=ws)
    services.add_candidate(listing, "=HYPERLINK(1)", SCORES)
    services.add_candidate(listing, "Meera Iyer", {"resume_analysis": ("scored", 60.0)})
    out = await export(client, me, listing, format="csv")
    rows = list(csv.DictReader(io.StringIO((await fetch(client, me, out["id"])).decode("utf-8-sig"))))
    assert [r["Candidate"] for r in rows] == ["'=HYPERLINK(1)", "Meera Iyer"]
    assert (rows[0]["Resume analysis"], rows[0]["AI interview"], rows[1]["AI interview"]) == ("86", "79", "")
    hidden = await export(client, me, listing, format="csv", hide_names=True)
    assert "Meera" not in (await fetch(client, me, hidden["id"])).decode()


async def test_files_are_dropped_after_a_day(client: AsyncClient, services: FakeServices, db: Database) -> None:
    ws = uuid.uuid4()
    listing, me = services.add_listing(ws), auth("manager", workspace_id=ws)
    a = services.add_candidate(listing, "Meera Iyer", SCORES)
    out = await export(client, me, listing, application_ids=[a])
    async with db.transaction() as tx:
        await tx.execute("update exports set expires_at = now() - interval '1 minute' where id = :id",
                         {"id": uuid.UUID(out["id"])})
    assert (await client.app.state.tidy_exports())["files_dropped"] == 1  # type: ignore[attr-defined]
    assert (await client.get(f"/v1/outcome/exports/{out['id']}", headers=me)).json()["status"] == "expired"


@pytest.mark.parametrize(("text", "expected"), [
    ("Rahul led it. rahul's team of 12", "X led it. X's team of 12"),
    ("Paid 4,500,000 in 2023", "Paid 4,500,000 in 2023"),
    ("Mail r.sharma+jobs@mail.example.in", "Mail [email hidden]"),
])
def test_hiding(text: str, expected: str) -> None:
    assert Hider("Rahul K Sharma", "r@example.in", "X")(text) == expected


def test_a_cell_never_starts_a_formula() -> None:
    assert [cell(v) for v in ("@SUM(A1)", "Meera", None)] == ["'@SUM(A1)", "Meera", ""]
