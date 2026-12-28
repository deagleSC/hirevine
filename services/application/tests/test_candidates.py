"""The candidates table and the review queue: the same people in the same order as sorting the whole listing here,
a page at a time."""

from __future__ import annotations

import json
import random
import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient

from hirevine_core.db import SYSTEM_CLAIMS, Database

from app.config import Settings
from tests.conftest import auth, outcome_token

STAGES = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
STATUSES = ["invited", "in_progress", "submitted", "scored", "failed", "missed", "stopped"]
NAMES = ["Asha Rao", "asha rao", "Émile Roy", "Emil Roy", "Zoya Khan", "Bilal Shah", "de Souza, Ana", "Ravi Kumar"]
CITIES = ["Pune", "Bengaluru", "", "New Delhi"]


async def fill(db: Database, workspace: uuid.UUID, n: int, seed: int = 7) -> uuid.UUID:
    """A listing with `n` candidates spread over every stage and status, many of them tied."""
    rand, listing = random.Random(seed), uuid.uuid4()
    snapshot = json.dumps([{"type": s, "threshold": 60} for s in STAGES])
    async with db.transaction(SYSTEM_CLAIMS) as tx:
        for i in range(n):
            app = {"a": uuid.uuid4(), "w": workspace, "j": listing, "c": uuid.uuid4()}
            name = rand.choice(NAMES)
            await tx.execute(
                "insert into applications (id, workspace_id, job_id, candidate_id, resume_id, candidate_name, "
                "candidate_email, current_city, pipeline_version, stages, notice_period_days, expected_ctc_lpa, "
                "status, created_at) values (:a, :w, :j, :c, gen_random_uuid(), :name, :email, :city, 1, "
                "cast(:s as jsonb), :notice, :ctc, :status, :at)",
                {**app, "name": name, "email": f"c{i}@example.com", "city": rand.choice(CITIES), "s": snapshot,
                 "notice": rand.choice([None, 0, 30, 90]), "ctc": rand.choice([None, 9, 12.5, 24]),
                 "status": "withdrawn" if rand.random() < 0.1 else "active",
                 # A few share the moment they applied, so only the ID tells them apart.
                 "at": datetime(2026, 12, 1, tzinfo=UTC) + timedelta(minutes=rand.randrange(max(1, n // 2)))})
            reached = rand.randrange(len(STAGES) + 1)  # 0: no stage yet
            for position, node in enumerate(STAGES[:reached]):
                status = "advanced" if position < reached - 1 else rand.choice(STATUSES)
                score = rand.choice([41, 60, 60, 78.5]) if status in ("advanced", "scored", "stopped") else None
                await tx.execute(
                    "insert into stage_runs (application_id, workspace_id, job_id, candidate_id, node_type, position, "
                    "status, score, recommendation) values (:a, :w, :j, :c, :node, :p, :s, :score, :rec)",
                    {**app, "node": node, "p": position, "s": status, "score": score,
                     "rec": None if score is None else "advance" if score >= 60 else "stop"})
    return listing


def waits(row: dict[str, Any]) -> bool:
    now = row["current"]
    return (row["status"] == "active" and now is not None and now["node_type"] != "outcome"
            and now["status"] in ("scored", "failed", "missed"))


def standing(row: dict[str, Any]) -> tuple[int, float]:
    now = row["current"]
    return (-STAGES.index(now["node_type"]) if now else 1, -(now["score"] if now and now["score"] is not None else -1))


def low(value: Any) -> float:
    return float("inf") if value is None else float(value)


SORTS = {
    "waiting": lambda r: (not waits(r), r["status"] != "active", *standing(r)),
    "resume": lambda r: -(r["resume_score"] if r["resume_score"] is not None else -1),
    "oldest": lambda r: 0,
    "notice": lambda r: low(r["fields"]["notice_period_days"]),
    "ctc": lambda r: low(r["fields"]["expected_ctc_lpa"]),
}


def ids(rows: list[dict[str, Any]]) -> list[str]:
    return [r["application_id"] for r in rows]


async def whole(client: AsyncClient, url: str, headers: dict[str, str], **params: Any) -> list[dict[str, Any]]:
    """Every row of a numbered list, checking that each page is what it says."""
    rows: list[dict[str, Any]] = []
    page = 1
    while True:
        body = (await client.get(url, headers=headers, params={"page": page, "page_size": 7, **params})).json()
        assert body["page"] == page and len(body["items"]) == min(7, body["total"] - len(rows))
        rows += body["items"]
        if len(rows) == body["total"]:
            return rows
        page += 1


async def test_pages_hold_everyone_in_the_order_asked_for(client: AsyncClient, db: Database,
                                                          settings: Settings) -> None:
    workspace = uuid.uuid4()
    listing = await fill(db, workspace, 80)
    me, url = auth("manager", workspace_id=workspace), f"/v1/application/listings/{listing}"
    # The listing whole, as other services read it.
    snapshot = await client.get(f"/internal/listings/{listing}/snapshot", params={"workspace_id": str(workspace)},
                                headers=outcome_token(settings))
    everyone = [{k: v for k, v in r.items() if k != "stages"} for r in snapshot.json()["rows"]]
    applied = sorted(everyone, key=lambda r: (r["applied_at"], r["application_id"]))

    for sort, key in SORTS.items():
        assert await whole(client, f"{url}/candidates", me, sort=sort) == sorted(applied, key=key), sort
    assert ids(await whole(client, f"{url}/candidates", me, sort="newest")) == ids(applied)[::-1]
    named = [r["candidate_name"] for r in await whole(client, f"{url}/candidates", me, sort="name")]
    assert list(dict.fromkeys(named)) == ["asha rao", "Asha Rao", "Bilal Shah", "de Souza, Ana", "Emil Roy",
                                          "Émile Roy", "Ravi Kumar", "Zoya Khan"]

    shows = {"waiting": waits, "in_progress": lambda r: r["status"] == "active" and r["current"] is not None
             and r["current"]["node_type"] != "outcome"
             and r["current"]["status"] in ("invited", "in_progress", "submitted")}
    for stage in STAGES:
        shows[stage] = lambda r, stage=stage: (r["status"] == "active" and r["current"] is not None
                                               and r["current"]["node_type"] == stage)
    for show, keep in shows.items():
        assert ids(await whole(client, f"{url}/candidates", me, sort="oldest", show=show)) == ids(
            [r for r in applied if keep(r)]), show

    found = await whole(client, f"{url}/candidates", me, sort="oldest", q="  RAO pune ")
    assert ids(found) == ids([r for r in applied if "rao" in r["candidate_name"].lower()
                              and r["fields"]["current_city"] == "Pune"]) and found
    assert await whole(client, f"{url}/candidates", me, q="100%") == []

    summary = (await client.get(f"{url}/candidates/summary", headers=me)).json()
    waiting = [r for r in applied if waits(r)]
    counts = Counter("withdrawn" if r["status"] == "withdrawn" else r["current"]["node_type"] if r["current"]
                     else "none" for r in applied)
    assert summary == {"listing_id": str(listing), "total": 80, "waiting": len(waiting), "counts": counts,
                       "recommended": sum(r["current"]["status"] == "scored"
                                          and r["current"]["recommendation"] == "advance" for r in waiting),
                       "closure": None, "reply_by": None}


async def test_the_queue_is_everyone_waiting_in_review_order(client: AsyncClient, db: Database) -> None:
    workspace = uuid.uuid4()
    listing = await fill(db, workspace, 80, seed=3)
    me, url = auth("manager", workspace_id=workspace), f"/v1/application/listings/{listing}/candidates"

    async def queue(**params: Any) -> list[dict[str, Any]]:
        rows, cursor = [], ""
        while True:
            asked = {"limit": 3, "cursor": cursor, **params}
            body = (await client.get(f"{url}/queue", headers=me, params=asked)).json()
            rows += body["items"]
            cursor = body["next_cursor"]
            if cursor is None:
                return rows

    table = await whole(client, url, me, show="waiting")
    queued = await queue()
    assert ids(queued) == ids(table) and len(table) > 9
    for mine, row in zip(queued, table, strict=True):
        assert mine["candidate_name"] == row["candidate_name"] and mine["resume_score"] == row["resume_score"]
        assert mine["current"] == {k: row["current"][k] for k in mine["current"]}
    # The table's search and stage narrow it, and the table says how many of its people wait.
    assert ids(await queue(q="roy", show="take_home")) == ids(
        [r for r in table if "Roy" in r["candidate_name"] and r["current"]["node_type"] == "take_home"])
    page = (await client.get(url, headers=me, params={"q": "roy"})).json()
    assert page["waiting"] == len(await queue(q="roy"))

    # Once the listing closes nobody waits.
    async with db.transaction(SYSTEM_CLAIMS) as tx:
        await tx.execute("insert into closures (job_id, workspace_id, mode) values (:j, :w, 'stop')",
                         {"j": listing, "w": workspace})
    assert await queue() == []
    summary = (await client.get(f"{url}/summary", headers=me)).json()
    assert (summary["waiting"], summary["recommended"], summary["closure"]["mode"]) == (0, 0, "stop")


async def test_people_by_id_a_page_past_the_end_and_other_workspaces(client: AsyncClient, db: Database) -> None:
    workspace = uuid.uuid4()
    listing = await fill(db, workspace, 30)
    me, url = auth("manager", workspace_id=workspace), f"/v1/application/listings/{listing}/candidates"
    everyone = await whole(client, url, me)

    two = [everyone[4]["application_id"], everyone[20]["application_id"]]
    body = (await client.get(url, headers=me, params={"ids": [*two, str(uuid.uuid4())]})).json()
    assert ids(body["items"]) == two and body["total"] == 2

    body = (await client.get(url, headers=me, params={"page": 10**20})).json()
    assert (body["page"], body["page_size"], len(body["items"])) == (2, 25, 5)

    them = auth("manager", workspace_id=uuid.uuid4())
    body = (await client.get(url, headers=them)).json()
    assert body == {"items": [], "page": 1, "page_size": 25, "total": 0, "waiting": 0}
    assert (await client.get(f"{url}/queue", headers=them)).json() == {"items": [], "next_cursor": None}
    assert (await client.get(f"{url}/summary", headers=them)).json()["total"] == 0


@pytest.mark.parametrize("cursor", ["abc", "1_2", "1_2_", f"x_600_1_{uuid.uuid4()}", f"99_600_1_{uuid.uuid4()}",
                                    f"1_600_{'9' * 30}_{uuid.uuid4()}"])
async def test_a_queue_cursor_we_did_not_make_is_refused(client: AsyncClient, cursor: str) -> None:
    r = await client.get(f"/v1/application/listings/{uuid.uuid4()}/candidates/queue", params={"cursor": cursor},
                         headers=auth("manager", workspace_id=uuid.uuid4()))
    assert (r.status_code, r.json()["code"]) == (400, "bad_cursor")
