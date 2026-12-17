"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid

from hirevine_core.db import Tx
from hirevine_events import Envelope, EventBus, consumer

from app.domain import applications as domain
from app.repo import applications as repo

#: Set by main.build_app: consumers publish through the app's bus.
BUS: dict[str, EventBus] = {}


@consumer("stage.scored", name="record-stage-score")
async def record_stage_score(tx: Tx, event: Envelope) -> None:
    await domain.on_scored(tx, BUS["bus"], event.data)


@consumer("user.deleted", name="erase-candidate")
async def erase_candidate(tx: Tx, event: Envelope) -> None:
    """Account deleted: every open application is withdrawn and the person's details are removed. The
    manager sees "withdrawn" with no details."""
    for app in await repo.for_user(tx, uuid.UUID(event.data["user_id"])):
        await domain.withdraw(tx, BUS["bus"], app, actor="system", actor_id=None)
        await repo.anonymise(tx, app["id"])


CONSUMERS = [record_stage_score, erase_candidate]
