"""This service's event consumers. Each one is idempotent through the inbox (hirevine_events)."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from hirevine_ai.cache import cache_in
from hirevine_core.db import Tx
from hirevine_events import Envelope, consumer

from app.domain import analysis
from app.repo import screening as repo

log = logging.getLogger("hirevine.screening.events")

#: Set by main.build_app: the bus, neighbour services and storage the consumers use.
DEPS: dict[str, Any] = {}


@consumer("application.submitted", name="analyse-resume", retries=3)
async def analyse_resume(tx: Tx, event: Envelope) -> None:
    assert event.workspace_id is not None
    with cache_in(DEPS["db"]):
        await analysis.on_submitted(tx, DEPS["bus"], DEPS["services"], event.data, event.workspace_id,
                                    DEPS["budget"])


@consumer("user.deleted", name="erase-resumes")
async def erase_resumes(tx: Tx, event: Envelope) -> None:
    """Account deleted: files and their text go; analyses keep only de-identified scores."""
    candidate_id = uuid.UUID(event.data["user_id"])
    keys = await repo.delete_resumes_for(tx, candidate_id)
    await repo.erase_analyses_for(tx, candidate_id)

    async def delete_files() -> None:
        for key in keys:
            try:
                await DEPS["storage"].delete(key)
            except Exception:
                log.exception("could not delete %s", key)

    tx.after_commit(delete_files)


CONSUMERS = [analyse_resume, erase_resumes]
