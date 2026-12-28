"""Analytics consumers: each hiring event fills in its part of the read models. Each one is idempotent through the
inbox, and the writes upsert, so a repeated or late event changes nothing it shouldn't."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.repo import facts, reports

#: Set by main.build_app: the settings (model and voice prices).
DEPS: dict[str, Any] = {}


def _ws(event: Envelope) -> uuid.UUID:
    assert event.workspace_id is not None
    return event.workspace_id


@consumer("listing.published", name="record-listing-published")
async def listing_published(tx: Tx, event: Envelope) -> None:
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), published_at=event.time,
                        pipeline_version=event.data["version"])


@consumer("listing.closed", name="record-listing-closed")
async def listing_closed(tx: Tx, event: Envelope) -> None:
    # Sent again with `stop` when the manager stops waiting: the close time stays the first one.
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), closed_at=event.time,
                        close_mode=event.data["mode"])


@consumer("listing.moderated", name="record-listing-moderated")
async def listing_moderated(tx: Tx, event: Envelope) -> None:
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), hidden=event.data["action"] == "hide")


@consumer("applications.settled", name="record-applications-settled")
async def applications_settled(tx: Tx, event: Envelope) -> None:
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), settled_at=event.time)


@consumer("outcome.ready", name="record-outcome-ready")
async def outcome_ready(tx: Tx, event: Envelope) -> None:
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), ready_at=event.time)


@consumer("outcome.released", name="record-outcome-released")
async def outcome_released(tx: Tx, event: Envelope) -> None:
    recipients = [str(r["application_id"]) for r in event.data["recipients"]]
    await facts.listing(tx, uuid.UUID(event.data["listing_id"]), _ws(event), released_at=event.time,
                        released_count=len(recipients))
    await facts.released(tx, recipients, event.time)


@consumer("application.submitted", name="record-application-submitted")
async def application_submitted(tx: Tx, event: Envelope) -> None:
    await facts.application(tx, event.data, _ws(event), event.time)
    # Applying starts the resume analysis: the first node is reached at the moment of applying.
    await facts.stage(tx, event.data | {"node_type": "resume_analysis"}, _ws(event), invited_at=event.time)


@consumer("application.withdrawn", name="record-application-withdrawn")
async def application_withdrawn(tx: Tx, event: Envelope) -> None:
    await facts.application_update(tx, event.data["application_id"], withdrawn_at=event.time)


@consumer("stage.invited", name="record-stage-invited")
async def stage_invited(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), invited_at=event.time)


@consumer("stage.started", name="record-stage-started")
async def stage_started(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), started_at=event.time, mode=event.data.get("mode"))


@consumer("stage.submitted", name="record-stage-submitted")
async def stage_submitted(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), submitted_at=event.time, submitted_by=event.data["by"])


@consumer("stage.extended", name="record-stage-extended")
async def stage_extended(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), extended_at=event.time)


@consumer("stage.scored", name="record-stage-scored")
async def stage_scored(tx: Tx, event: Envelope) -> None:
    d = event.data
    score = round(float(d["score"]), 1) if d.get("score") is not None and d["status"] == "scored" else None
    await facts.stage(tx, d, _ws(event), scored_at=event.time, score_status=d["status"], score=score,
                      reason=d.get("reason"))


@consumer("stage.advanced", name="record-stage-advanced")
async def stage_advanced(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), decision="advanced", decided_by=event.data["by"],
                      decided_at=event.time, recommendation=event.data.get("recommendation"))


@consumer("stage.stopped", name="record-stage-stopped")
async def stage_stopped(tx: Tx, event: Envelope) -> None:
    await facts.stage(tx, event.data, _ws(event), decision="stopped", decided_by=event.data["by"],
                      decided_at=event.time, recommendation=event.data.get("recommendation"))


@consumer("ai.usage.recorded", name="record-ai-usage")
async def ai_usage(tx: Tx, event: Envelope) -> None:
    prices = DEPS["settings"].price_table
    for item in event.data["items"]:
        cost = prices.cost_inr(item["model"], item["input_tokens"], item["output_tokens"])
        await facts.usage(tx, event.id, event.workspace_id, event.subject, event.data["service"], event.time, item,
                          cost)


@consumer("user.deleted", name="erase-candidate-facts")
async def erase_candidate(tx: Tx, event: Envelope) -> None:
    await facts.erase_candidate(tx, uuid.UUID(event.data["user_id"]))
    await reports.forget_author(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [listing_published, listing_closed, listing_moderated, applications_settled, outcome_ready,
             outcome_released, application_submitted, application_withdrawn, stage_invited, stage_started,
             stage_submitted, stage_extended, stage_scored, stage_advanced, stage_stopped, ai_usage, erase_candidate]
