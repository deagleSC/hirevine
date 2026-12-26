"""The roadmap board: it starts filled, cards keep their place, and every change is in the audit log."""

from __future__ import annotations

import asyncio
import uuid

from httpx import AsyncClient

from tests.conftest import auth

PATH = "/v1/admin/roadmap"


def column(board: list[dict], status: str) -> list[str]:
    return [c["title"] for c in board if c["status"] == status]


async def add(client: AsyncClient, title: str, status: str = "next") -> str:
    r = await client.post(PATH, headers=auth(), json={"title": title, "track": "run", "status": status})
    assert r.status_code == 201
    return next(c["id"] for c in r.json()["items"] if c["title"] == title)


async def actions(client: AsyncClient, card: str) -> list[dict]:
    items = (await client.get(f"/v1/admin/audit?target_id={card}", headers=auth())).json()["items"]
    return [{"action": e["action"], **e["detail"]} for e in items]


async def test_the_board_starts_with_the_roadmap(client: AsyncClient) -> None:
    board = (await client.get(PATH, headers=auth())).json()["items"]
    assert "Motion in the platform apps" in column(board, "done")
    assert "Closed pilot" in column(board, "later")
    for role in ("manager", "candidate"):
        assert (await client.get(PATH, headers=auth(role, workspace_id=uuid.uuid4()))).status_code == 403


async def test_moving_a_card_keeps_the_order_and_is_logged(client: AsyncClient) -> None:
    a, b, c = [await add(client, f"{n}-{uuid.uuid4().hex}") for n in "abc"]
    move = f"{PATH}/{a}/move"

    async def ids(status: str) -> list[str]:
        return [x["id"] for x in (await client.get(PATH, headers=auth())).json()["items"] if x["status"] == status]

    assert (await ids("next"))[:3] == [c, b, a]  # new cards go on top
    await client.post(move, headers=auth(), json={"status": "next", "before": b})
    assert (await ids("next"))[:3] == [c, a, b]
    await client.post(move, headers=auth(), json={"status": "next", "before": b})  # where it already is
    assert len(await actions(client, a)) == 2
    await client.post(move, headers=auth(), json={"status": "done"})
    assert (await ids("done"))[-1] == a and a not in await ids("next")
    # A card to go above that has left the column: it goes last.
    await client.post(f"{PATH}/{b}/move", headers=auth(), json={"status": "done", "before": c})
    assert (await ids("done"))[-2:] == [a, b]
    moved = (await actions(client, a))[0]
    assert (moved["action"], moved["from"], moved["to"]) == ("roadmap.card_moved", "next", "done")


async def test_two_moves_at_once_both_count(client: AsyncClient) -> None:
    cards = [await add(client, uuid.uuid4().hex, "doing") for _ in range(4)]
    await asyncio.gather(*(client.post(f"{PATH}/{c}/move", headers=auth(), json={"status": "later"}) for c in cards))
    board = (await client.get(PATH, headers=auth())).json()["items"]
    assert {c["id"] for c in board if c["status"] == "later"} >= set(cards)


async def test_editing_and_removing(client: AsyncClient) -> None:
    card = await add(client, uuid.uuid4().hex)
    body = {"title": "Renamed", "track": "prove", "notes": "Why", "link": "https://github.com/deagleSC/hirevine/pull/1"}
    board = (await client.put(f"{PATH}/{card}", headers=auth(), json=body)).json()["items"]
    assert body.items() <= next(c for c in board if c["id"] == card).items()
    for bad in ({"title": " "}, {"track": "misc"}, {"link": "javascript:alert(1)"}, {"link": "http://x.in"}):
        assert (await client.put(f"{PATH}/{card}", headers=auth(), json=body | bad)).status_code == 422, bad
    board = (await client.delete(f"{PATH}/{card}", headers=auth())).json()["items"]
    assert card not in [c["id"] for c in board]
    assert (await client.delete(f"{PATH}/{card}", headers=auth())).status_code == 404
    assert (await client.post(f"{PATH}/{card}/move", headers=auth(), json={"status": "done"})).status_code == 404
    assert [a["action"] for a in await actions(client, card)] == [
        "roadmap.card_removed", "roadmap.card_edited", "roadmap.card_added"]
