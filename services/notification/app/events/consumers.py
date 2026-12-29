"""This service's event consumers: each event in the catalog marked for notification becomes one or two
notifications. Idempotent through the inbox, and through a unique key per event and audience."""

from __future__ import annotations

import uuid
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain.compose import compose
from app.repo import notifications as repo

#: Set by main.build_app.
DEPS: dict[str, Any] = {}


async def _notify(tx: Tx, event: Envelope) -> None:
    listing = event.data.get("listing_id")
    title = await DEPS["listings"].title(uuid.UUID(str(listing))) if listing else ""
    for n in compose(event.type, event.data, event.workspace_id, title):
        if n.rollup:
            await repo.add_grouped(tx, audience=n.audience, workspace_id=n.workspace_id, kind=n.kind,
                                   group_key=n.rollup.group, source_event_id=event.id,
                                   single=(n.title, n.body, n.link),
                                   rolled=(n.rollup.title, n.rollup.body, n.rollup.link))
            continue
        await repo.add(tx, audience=n.audience, user_id=n.user_id, workspace_id=n.workspace_id, kind=n.kind,
                       title=n.title, body=n.body, link=n.link, source_event_id=event.id)


@consumer("application.submitted", name="notify-application-submitted")
async def on_submitted(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("application.withdrawn", name="notify-application-withdrawn")
async def on_withdrawn(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("stage.scored", name="notify-stage-scored")
async def on_scored(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("stage.invited", name="notify-stage-invited")
async def on_invited(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("stage.submitted", name="notify-stage-submitted")
async def on_stage_submitted(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("stage.extended", name="notify-stage-extended")
async def on_extended(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("listing.cap_reached", name="notify-cap-reached")
async def on_cap_reached(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("listing.moderated", name="notify-listing-moderated")
async def on_moderated(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("quota.granted", name="notify-quota-granted")
async def on_quota_granted(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("budget.exceeded", name="notify-budget-exceeded")
async def on_budget_exceeded(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("listing.closed", name="notify-listing-closed")
async def on_listing_closed(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("outcome.ready", name="notify-outcome-ready")
async def on_outcome_ready(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("outcome.released", name="notify-outcome-released")
async def on_outcome_released(tx: Tx, event: Envelope) -> None:
    """Every candidate hears at once that their decision is ready (one notification each)."""
    await _notify(tx, event)


@consumer("support.replied", name="notify-support-replied")
async def on_support_replied(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("export.ready", name="notify-export-ready")
async def on_export_ready(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("support.received", name="notify-support-received")
async def on_support_received(tx: Tx, event: Envelope) -> None:
    await _notify(tx, event)


@consumer("user.deleted", name="erase-notifications")
async def on_user_deleted(tx: Tx, event: Envelope) -> None:
    await repo.delete_for_user(tx, uuid.UUID(event.data["user_id"]))


CONSUMERS = [on_submitted, on_withdrawn, on_scored, on_invited, on_cap_reached, on_moderated, on_quota_granted,
             on_budget_exceeded, on_user_deleted, on_stage_submitted, on_extended, on_listing_closed,
             on_outcome_ready, on_outcome_released, on_support_replied, on_support_received,
             on_export_ready]
