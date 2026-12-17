"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import uuid

from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.repo import pings


@consumer("platform.pinged", name="record-ping")
async def record_ping(tx: Tx, event: Envelope) -> None:
    assert event.workspace_id is not None
    await pings.record_receipt(tx, uuid.UUID(event.data["ping_id"]), event.workspace_id, event.id)


CONSUMERS = [record_ping]
