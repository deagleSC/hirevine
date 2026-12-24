"""System actions worth an entry in the audit log, from the events that announce them, and erasing what a deleted
user wrote to support."""

from __future__ import annotations

import uuid

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.repo import audit, support


@consumer("listing.cap_reached", name="audit-cap-reached")
async def cap_reached(tx: Tx, event: Envelope) -> None:
    await audit.write(tx, actor_kind="system", actor_id=None, actor_email=None, action="listing.cap_reached",
                      target_type="listing", target_id=event.data["listing_id"], workspace_id=event.workspace_id,
                      detail={"applicants": event.data["applicants"], "cap": event.data["cap"]})


@consumer("budget.exceeded", name="audit-budget-exceeded")
async def budget_exceeded(tx: Tx, event: Envelope) -> None:
    scope = event.data["scope"]
    await audit.write(tx, actor_kind="system", actor_id=None, actor_email=None, action="ai.budget_exceeded",
                      target_type=scope, target_id=event.workspace_id or "platform", workspace_id=event.workspace_id,
                      detail={k: event.data[k] for k in ("day", "spent_inr", "limit_inr")})


@consumer("user.deleted", name="erase-support-requests")
async def user_deleted(tx: Tx, event: Envelope) -> None:
    await support.erase_user(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [cap_reached, budget_exceeded, user_deleted]
