"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import invites, plan

#: Set by main.build_app: consumers publish through the app's bus and price usage with its settings.
DEPS: dict[str, Any] = {}


@consumer("workspace.created", name="grant-free-plan")
async def grant_free_plan(tx: Tx, event: Envelope) -> None:
    assert event.workspace_id is not None
    await plan.ensure_free_grant(tx, DEPS["bus"], event.workspace_id)


@consumer("ai.usage.recorded", name="record-ai-usage")
async def record_ai_usage(tx: Tx, event: Envelope) -> None:
    await plan.record_usage(tx, DEPS["bus"], DEPS["settings"], event.id, event.workspace_id, event.data, event.time)


@consumer("user.deleted", name="erase-invites")
async def user_deleted(tx: Tx, event: Envelope) -> None:
    await invites.erase_user(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [grant_free_plan, record_ai_usage, user_deleted]
