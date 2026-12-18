"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import attempts, pools, takehomes
from app.repo import assessment as repo
from app.repo import takehome as repo_th

#: Set by main.build_app: the bus, the listing client, the budget gate, GitHub, storage and settings.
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


# ---- take-homes -----------------------------------------------------------------------------------


@consumer("listing.published", name="copy-takehome-brief", retries=3)
async def copy_brief(tx: Tx, event: Envelope) -> None:
    """Keep the published version's brief and rubric, so later draft edits never change an open take-home."""
    assert event.workspace_id is not None
    await takehomes.ensure_brief(tx, DEPS["services"], listing_id=uuid.UUID(str(event.data["listing_id"])),
                                 version=int(event.data["version"]), workspace_id=event.workspace_id)


@consumer("stage.invited", name="prepare-takehome", retries=3)
async def prepare_takehome(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") != takehomes.NODE:
        return
    assert event.workspace_id is not None
    await takehomes.prepare(tx, DEPS["services"], event.data, event.workspace_id)


@consumer("stage.submitted", name="review-takehome", retries=3)
async def review_takehome(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") != takehomes.NODE:
        return
    t = await repo_th.for_application(tx, uuid.UUID(str(event.data["application_id"])))
    if t is not None:
        await takehomes.review(tx, DEPS["bus"], DEPS["budget"], DEPS["github"], DEPS["storage"], DEPS["settings"],
                               t["id"])


@consumer("stage.extended", name="extend-takehome")
async def extend_takehome(tx: Tx, event: Envelope) -> None:
    if event.data.get("node_type") == takehomes.NODE:
        await takehomes.extend(tx, event.data)


@consumer("application.withdrawn", name="close-takehome")
async def close_takehome(tx: Tx, event: Envelope) -> None:
    await takehomes.close(tx, uuid.UUID(str(event.data["application_id"])))


@consumer("user.deleted", name="erase-takehome-submissions")
async def erase_takehomes(tx: Tx, event: Envelope) -> None:
    """Account deleted: links, documents, file names and quotes go; de-identified scores stay."""
    await takehomes.erase(tx, DEPS["storage"], uuid.UUID(event.data["user_id"]))


CONSUMERS = [generate_pool, prepare_attempt, grade_attempt, close_attempt, erase_answers,
             copy_brief, prepare_takehome, review_takehome, extend_takehome, close_takehome, erase_takehomes]
