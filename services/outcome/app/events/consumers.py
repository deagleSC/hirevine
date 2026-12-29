"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import exports
from app.domain import reports as domain
from app.repo import exports as export_repo
from app.repo import outcome as repo

#: Set by main.build_app: the bus, the internal services, the budget gate, the database and the settings.
DEPS: dict[str, Any] = {}


@consumer("applications.settled", name="freeze-outcomes")
async def freeze_outcomes(tx: Tx, event: Envelope) -> None:
    """Every stage on a closed listing has ended: compute the scores, freeze them and queue the drafts."""
    assert event.workspace_id is not None
    await domain.freeze(tx, DEPS["bus"], DEPS["services"], uuid.UUID(str(event.data["listing_id"])),
                        event.workspace_id)


@consumer("outcome.drafts.requested", name="draft-outcome-messages")
async def draft_outcome_messages(tx: Tx, event: Envelope) -> None:
    """Draft a batch of a listing's pending messages (in their own transactions); asks again while any are left."""
    s = DEPS["settings"]
    await domain.draft_batch(DEPS["db"], DEPS["bus"], DEPS["services"], DEPS["budget"],
                             uuid.UUID(str(event.data["listing_id"])), batch=s.draft_batch,
                             concurrency=s.draft_concurrency)


@consumer("candidates.exported", name="prepare-export")
async def prepare_export(tx: Tx, event: Envelope) -> None:
    """Several reports take a while: gather and lay them out here, then tell the person who asked."""
    await exports.prepare(DEPS["db"], DEPS["bus"], DEPS["services"], uuid.UUID(str(event.data["export_id"])))


@consumer("user.deleted", name="erase-outcomes")
async def erase_outcomes(tx: Tx, event: Envelope) -> None:
    await repo.erase_candidate(tx, uuid.UUID(event.data["user_id"]))
    await export_repo.erase_candidate(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [freeze_outcomes, draft_outcome_messages, prepare_export, erase_outcomes]
