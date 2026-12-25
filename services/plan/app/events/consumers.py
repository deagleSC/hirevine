"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import plan

#: Set by main.build_app: consumers publish through the app's bus and price usage with its settings.
DEPS: dict[str, Any] = {}


@consumer("workspace.created", name="grant-free-plan")
async def grant_free_plan(tx: Tx, event: Envelope) -> None:
    assert event.workspace_id is not None
    await plan.ensure_free_grant(tx, DEPS["bus"], event.workspace_id)
    # An invited organisation may start with more or fewer listings than the free plan has.
    listings, granted_by = event.data.get("listings"), event.data.get("granted_by")
    if listings is not None and granted_by:
        difference = listings - (await plan.free_plan(tx))["listing_grant"]
        if difference:
            await plan.add_grant(tx, DEPS["bus"], event.workspace_id, difference, uuid.UUID(granted_by),
                                 "Set when Hirevine invited the organisation")


@consumer("ai.usage.recorded", name="record-ai-usage")
async def record_ai_usage(tx: Tx, event: Envelope) -> None:
    await plan.record_usage(tx, DEPS["bus"], DEPS["settings"], event.id, event.workspace_id, event.data, event.time)


CONSUMERS = [grant_free_plan, record_ai_usage]
