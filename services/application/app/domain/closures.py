"""Closing a listing (product spec, edge cases: "Listing closed while candidates are mid-pipeline").

The listing service closes the listing and sends `listing.closed`; from then on no one is advanced, stopped or given
more time on the board, and outcomes are decided on the outcome page instead.

- `stop`: runs nobody has started (invited) and missed runs are stopped at once ("Not completed"). A candidate in a
  timed stage right now (an assessment or interview in progress) finishes it, because stopping them mid-answer
  throws away work the server clock already bounds, and handed-in work is still scored.
- `wait`: candidates finish the stage they are in until the cut-off; the cron then stops whoever hasn't started.

A closure is settled when no run is invited, in progress or being scored. Then `applications.settled` goes out once,
and the outcome service computes and freezes the scores.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime
from typing import Any

from hirevine_core.db import Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.domain import applications as domain
from app.repo import applications as repo

log = logging.getLogger("hirevine.application.closures")

NOT_COMPLETED = "Not completed: the listing closed"
NOT_BY_CUTOFF = "Not completed by the listing's cut-off"


async def on_closed(tx: Tx, bus: EventBus, data: dict[str, Any], workspace_id: uuid.UUID) -> None:
    """listing.closed: record it, stop whoever hasn't started when the manager chose to stop now, and settle if
    nothing is under way."""
    job_id = uuid.UUID(str(data["listing_id"]))
    cutoff = data.get("cutoff_at")
    closure = await repo.upsert_closure(
        tx, job_id=job_id, workspace_id=workspace_id, mode=data["mode"],
        cutoff_at=datetime.fromisoformat(str(cutoff)) if cutoff else None)
    if closure is None:  # already settled: a late "stop waiting" changes nothing
        return
    if data["mode"] == "stop":
        await stop_unstarted(tx, job_id, NOT_COMPLETED)
    await settle(tx, bus, job_id)


async def stop_unstarted(tx: Tx, job_id: uuid.UUID, note: str) -> int:
    runs = await repo.runs_to_stop(tx, job_id)
    for run in runs:
        await domain.move(tx, run, "stopped", actor="system", actor_id=None, note=note, reason="listing_closed")
    return len(runs)


async def settle(tx: Tx, bus: EventBus, job_id: uuid.UUID) -> bool:
    """Settle a closed listing once nothing is under way: `applications.settled`, once. Safe to call after any
    change to a run; does nothing for an open listing."""
    closure = await repo.closure(tx, job_id, for_update=True)
    if closure is None or closure["settled_at"] is not None:
        return False
    if await repo.open_runs(tx, job_id):
        return False
    done = await repo.settle(tx, job_id)
    if done is None:
        return False
    await bus.publish(tx, bus.event("applications.settled", subject=job_id, workspace_id=done["workspace_id"],
                                    data={"listing_id": job_id, "applications": done["applications"] or 0}))
    log.info("listing %s settled with %s applications", job_id, done["applications"])
    return True


async def ensure_open(tx: Tx, job_id: uuid.UUID) -> None:
    """The board's decisions (advance, stop, extend) end when the listing closes."""
    if await repo.closure(tx, job_id) is not None:
        raise Problem(409, "listing_closed", "This listing is closed",
                      detail="Candidates cannot be advanced any longer. Decide outcomes on the Outcome page.")


async def is_closed(tx: Tx, job_id: uuid.UUID) -> bool:
    return await repo.closure(tx, job_id) is not None


async def sweep(db: Database, bus: EventBus) -> dict[str, int]:
    """Cron: stop whoever hasn't started once a waiting listing's cut-off passes, then settle any closed listing
    that has nothing left under way (a run can end without an event this service hears, such as a missed
    deadline)."""
    stopped = settled = 0
    async with db.transaction() as tx:
        for c in await repo.closures_past_cutoff(tx):
            stopped += await stop_unstarted(tx, c["job_id"], NOT_BY_CUTOFF)
    async with db.transaction() as tx:
        for c in await repo.unsettled_closures(tx):
            settled += int(await settle(tx, bus, c["job_id"]))
    return {"stopped": stopped, "settled": settled}
