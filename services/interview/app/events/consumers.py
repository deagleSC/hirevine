"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import sessions
from app.repo import interview as repo

#: Set by main.build_app: the bus, the listing and screening client, the budget gate and settings.
DEPS: dict[str, Any] = {}


@consumer("stage.invited", name="prepare-interview", retries=3)
async def prepare_interview(tx: Tx, event: Envelope) -> None:
    """Create the session and build the plan at the invite, so the candidate never waits for it."""
    if event.data.get("node_type") != sessions.NODE:
        return
    assert event.workspace_id is not None
    await sessions.prepare(tx, DEPS["bus"], DEPS["services"], DEPS["budget"], event.data, event.workspace_id)


@consumer("stage.submitted", name="score-interview", retries=3)
async def score_interview(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") != sessions.NODE:
        return
    s = await repo.session_for_application(tx, uuid.UUID(str(event.data["application_id"])))
    if s is not None:
        await sessions.score(tx, DEPS["bus"], DEPS["budget"], s["id"])


@consumer("application.withdrawn", name="close-interview")
async def close_interview(tx: Tx, event: Envelope) -> None:
    await sessions.close(tx, uuid.UUID(str(event.data["application_id"])))


@consumer("user.deleted", name="erase-interview-answers")
async def erase_answers(tx: Tx, event: Envelope) -> None:
    """Account deleted: the candidate's words and quotes go; the questions and de-identified scores stay."""
    await repo.erase_for(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [prepare_interview, score_interview, close_interview, erase_answers]
