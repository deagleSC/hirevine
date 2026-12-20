"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import logging
import uuid

from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_core.http import call_internal
from hirevine_events import Envelope, EventBus, consumer

from app.config import get_settings
from app.domain import listings as domain
from app.repo import listings

log = logging.getLogger("hirevine.listing.events")

#: Set by main.build_app: consumers publish `pipeline.versioned` through the app's bus.
BUS: dict[str, EventBus] = {}


@consumer("pipeline.patch.approved", name="apply-approved-patch")
async def apply_approved_patch(tx: Tx, event: Envelope) -> None:
    """The fallback path for an approved chat change: the builder normally applies it with a direct call
    while the manager waits; if that call failed, this applies it. A patch is applied once either way."""
    patch_id = uuid.UUID(event.data["patch_id"])
    if await listings.version_for_patch(tx, patch_id):
        return
    settings = get_settings()
    resp = await call_internal(settings, "builder", settings.builder_url, "GET", f"/internal/patches/{patch_id}")
    resp.raise_for_status()
    patch = resp.json()
    try:
        await domain.apply_chat_patch(
            tx, BUS["bus"], uuid.UUID(event.data["listing_id"]), patch_id=patch_id,
            base_version=event.data["base_version"], operations=patch["operations"], changes=patch["changes"],
            actor_id=uuid.UUID(patch["actor_id"]))
    except Problem as exc:
        # A newer version exists or the listing closed: the change can't apply any more. Retrying won't help.
        log.warning("approved patch %s not applied: %s", patch_id, exc.code)


@consumer("application.submitted", name="lock-listing-on-first-application")
async def lock_on_first_application(tx: Tx, event: Envelope) -> None:
    """The first application locks the listing: from then on its details and pipeline don't change."""
    await listings.mark_applied(tx, uuid.UUID(str(event.data["listing_id"])))


CONSUMERS = [apply_approved_patch, lock_on_first_application]
