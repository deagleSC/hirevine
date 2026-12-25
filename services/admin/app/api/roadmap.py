"""The roadmap board in the admin app, under `/v1/admin/roadmap`: cards in four columns, every change audited.
The roadmap document says why and in what order; this says where each item stands."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Request

from hirevine_core.auth import Principal
from hirevine_core.errors import Problem

from app.api import schemas
from app.api.routes import Admin, _db, _email
from app.repo import audit, roadmap

desk = APIRouter(prefix="/v1/admin/roadmap", tags=["admin"])


def missing() -> Problem:
    return Problem(404, "not_found", "That card isn't on the board any more")


def _cards(rows: list[dict[str, Any]]) -> list[schemas.AdminRoadmapCard]:
    return [schemas.AdminRoadmapCard(**{k: r[k] for k in schemas.AdminRoadmapCard.model_fields}) for r in rows]


def _column(rows: list[dict[str, Any]], status: str, without: uuid.UUID | None = None) -> list[uuid.UUID]:
    return [r["id"] for r in rows if r["status"] == status and r["id"] != without]


@desk.get("", response_model=list[schemas.AdminRoadmapCard], operation_id="admin_roadmap")
async def board(request: Request, principal: Principal = Admin) -> list[schemas.AdminRoadmapCard]:
    """Every card. Within a column they come in board order."""
    async with _db(request).transaction(principal.claims()) as tx:
        return _cards(await roadmap.cards(tx))


async def _log(request: Request, principal: Principal, tx: Any, action: str, card_id: uuid.UUID,
               **detail: Any) -> None:
    await audit.write(tx, actor_kind="admin", actor_id=principal.user_id,
                      actor_email=await _email(request, principal.user_id), action=action, target_type="roadmap_card",
                      target_id=card_id, detail=detail)


@desk.post("", response_model=list[schemas.AdminRoadmapCard], status_code=201, operation_id="admin_roadmap_add")
async def add(body: schemas.AdminRoadmapNew, request: Request,
              principal: Principal = Admin) -> list[schemas.AdminRoadmapCard]:
    """Add a card at the top of a column. Returns the whole board."""
    async with _db(request).transaction(principal.claims()) as tx:
        rows = await roadmap.cards(tx, lock=True)
        card_id = await roadmap.create(tx, **body.model_dump())
        await roadmap.arrange(tx, body.status, [card_id, *_column(rows, body.status)])
        await _log(request, principal, tx, "roadmap.card_added", card_id, title=body.title, status=body.status)
        return _cards(await roadmap.cards(tx))


@desk.put("/{card_id}", response_model=list[schemas.AdminRoadmapCard], operation_id="admin_roadmap_edit")
async def edit(card_id: uuid.UUID, body: schemas.AdminRoadmapEdit, request: Request,
               principal: Principal = Admin) -> list[schemas.AdminRoadmapCard]:
    async with _db(request).transaction(principal.claims()) as tx:
        if await roadmap.get(tx, card_id) is None:
            raise missing()
        await roadmap.edit(tx, card_id, **body.model_dump())
        await _log(request, principal, tx, "roadmap.card_edited", card_id, title=body.title)
        return _cards(await roadmap.cards(tx))


@desk.post("/{card_id}/move", response_model=list[schemas.AdminRoadmapCard], operation_id="admin_roadmap_move")
async def move(card_id: uuid.UUID, body: schemas.AdminRoadmapMove, request: Request,
               principal: Principal = Admin) -> list[schemas.AdminRoadmapCard]:
    """Put a card in a column, above `before`, or at the end without it (or when that card has since left)."""
    async with _db(request).transaction(principal.claims()) as tx:
        rows = await roadmap.cards(tx, lock=True)
        card = next((r for r in rows if r["id"] == card_id), None)
        if card is None:
            raise missing()
        column = _column(rows, body.status, without=card_id)
        at = column.index(body.before) if body.before in column else len(column)
        column.insert(at, card_id)
        if column == _column(rows, body.status):
            return _cards(rows)  # dropped where it was
        await roadmap.arrange(tx, body.status, column)
        if card["status"] != body.status:
            await roadmap.arrange(tx, card["status"], _column(rows, card["status"], without=card_id))
        await roadmap.touch(tx, card_id)
        await _log(request, principal, tx, "roadmap.card_moved", card_id, title=card["title"],
                   **{"from": card["status"], "to": body.status, "place": at + 1})
        return _cards(await roadmap.cards(tx))


@desk.delete("/{card_id}", response_model=list[schemas.AdminRoadmapCard], operation_id="admin_roadmap_remove")
async def remove(card_id: uuid.UUID, request: Request,
                 principal: Principal = Admin) -> list[schemas.AdminRoadmapCard]:
    async with _db(request).transaction(principal.claims()) as tx:
        card = await roadmap.get(tx, card_id)
        if card is None:
            raise missing()
        await roadmap.delete(tx, card_id)
        await _log(request, principal, tx, "roadmap.card_removed", card_id, title=card["title"])
        return _cards(await roadmap.cards(tx))
