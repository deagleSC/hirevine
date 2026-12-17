"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.repo import threads


@consumer("listing.published", name="mark-listing-published")
async def mark_listing_published(tx: Tx, event: Envelope) -> None:
    """The chat for a published listing says so: changes from now on make a new version that new applicants get."""
    await threads.set_listing_status(tx, uuid.UUID(event.data["listing_id"]), "published")


CONSUMERS = [mark_listing_published]
