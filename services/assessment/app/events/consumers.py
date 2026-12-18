"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import attempts, pools
from app.repo import assessment as repo

#: Set by main.build_app: the bus, the listing client and the budget gate the consumers use.
DEPS: dict[str, Any] = {}


@consumer("listing.published", name="generate-oa-pool", retries=3)
async def generate_pool(tx: Tx, event: Envelope) -> None:
    """Write the question pool as soon as the listing is live, so the first candidate doesn't wait."""
    assert event.workspace_id is not None
    await pools.ensure_pool(tx, DEPS["bus"], DEPS["services"], DEPS["budget"],
                            listing_id=uuid.UUID(str(event.data["listing_id"])), version=int(event.data["version"]),
                            workspace_id=event.workspace_id)


@consumer("stage.invited", name="prepare-oa-attempt", retries=3)
async def prepare_attempt(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") != attempts.NODE:
        return
    assert event.workspace_id is not None
    await attempts.prepare(tx, DEPS["bus"], DEPS["services"], DEPS["budget"], event.data, event.workspace_id)


@consumer("stage.submitted", name="grade-oa-attempt", retries=3)
async def grade_attempt(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") != attempts.NODE:
        return
    a = await repo.attempt_for_application(tx, uuid.UUID(str(event.data["application_id"])))
    if a is not None:
        await attempts.grade(tx, DEPS["bus"], DEPS["budget"], a["id"])


@consumer("application.withdrawn", name="close-oa-attempt")
async def close_attempt(tx: Tx, event: Envelope) -> None:
    await attempts.close(tx, uuid.UUID(str(event.data["application_id"])))


@consumer("user.deleted", name="erase-oa-answers")
async def erase_answers(tx: Tx, event: Envelope) -> None:
    """Account deleted: written answers and quotes go; de-identified scores stay."""
    await repo.erase_for(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [generate_pool, prepare_attempt, grade_attempt, close_attempt, erase_answers]
