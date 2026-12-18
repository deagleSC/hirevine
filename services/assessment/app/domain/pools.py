"""The question pool for a listing version: generated once when the listing is published (or at the first
invite, for listings published before this service existed), then drawn from for every candidate."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from hirevine_ai.budget import BudgetGate
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_events import EventBus

from app.domain.clients import Services, oa_node, skills_of
from app.graphs import oa_generate
from app.repo import assessment as repo

log = logging.getLogger("hirevine.assessment.pools")

CONFIG_KEYS = ("question_count", "mcq_share", "difficulty", "time_limit_minutes", "window_days")


def config_of(node: dict[str, Any]) -> dict[str, Any]:
    return {k: node[k] for k in CONFIG_KEYS if k in node}


async def ensure_pool(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, *,
                      listing_id: uuid.UUID, version: int, workspace_id: uuid.UUID) -> dict[str, Any] | None:
    """The pool for this version, generating it if needed. None when the version has no online assessment.

    A pool already ready (or failed for lack of good questions) is returned as is. When the day's AI budget is
    spent the pool waits (status waiting_budget) and the resume-waiting-pools cron generates it later. A model
    error raises, so the event bus retries and, after the last retry, the admin Jobs page shows it."""
    await repo.lock_pool(tx, listing_id, version)
    current = await repo.pool(tx, listing_id, version)
    if current is not None and current["status"] in ("ready", "failed"):
        return current
    listing = await services.listing(listing_id, version)
    node = oa_node(listing)
    if node is None:
        return None
    config = config_of(node)
    if gate is not None and not (status := await gate.check(workspace_id)).allowed:
        log.info("pool for %s v%s waits for the %s budget", listing_id, version, status.scope)
        return await repo.save_pool(tx, job_id=listing_id, version=version, workspace_id=workspace_id,
                                    status="waiting_budget", config=config)
    with metering() as meter:
        try:
            out = await oa_generate.generate(
                title=listing["title"], description=listing.get("description") or "", skills=skills_of(listing),
                question_count=node["question_count"], mcq_share=node["mcq_share"], difficulty=node["difficulty"])
            failure = None
        except oa_generate.NotEnoughQuestions as exc:
            out, failure = None, exc
        finally:
            if meter.calls:  # failed calls cost money too
                await bus.publish(tx, bus.event("ai.usage.recorded", subject=listing_id, workspace_id=workspace_id,
                                                data={"service": "assessment", "items": meter.items()}))
    if out is None:
        assert failure is not None
        log.warning("pool for %s v%s: %s", listing_id, version, failure)
        return await repo.save_pool(
            tx, job_id=listing_id, version=version, workspace_id=workspace_id, status="failed", config=config,
            reason="not_enough_questions", model_id=oa_generate.model_label(),
            prompt_version=oa_generate.prompt_label())
    saved = await repo.save_pool(tx, job_id=listing_id, version=version, workspace_id=workspace_id, status="ready",
                                 config=config, dropped=out["dropped"], model_id=oa_generate.model_label(),
                                 prompt_version=oa_generate.prompt_label())
    await repo.add_questions(tx, job_id=listing_id, version=version, workspace_id=workspace_id,
                             questions=out["questions"])
    return saved


async def resume_waiting(db: Database, bus: EventBus, services: Services, gate: BudgetGate) -> dict[str, int]:
    """Cron: generate pools that waited for the budget; then prepare the attempts that waited for them."""
    from app.domain import attempts  # the attempts module uses pools: import here to avoid a cycle

    done = waiting = 0
    async with db.transaction() as tx:
        rows = await repo.waiting_pools(tx)
    for row in rows:
        if not (await gate.check(row["workspace_id"])).allowed:
            waiting += 1
            continue
        try:
            async with db.transaction() as tx:
                await tx.execute("update pools set status = 'generating' where job_id = :j and pipeline_version = :v "
                                 "and status = 'waiting_budget'", {"j": row["job_id"], "v": row["pipeline_version"]})
                pool = await ensure_pool(tx, bus, services, gate, listing_id=row["job_id"],
                                         version=row["pipeline_version"], workspace_id=row["workspace_id"])
                if pool is not None and pool["status"] != "waiting_budget":
                    await attempts.fill_waiting(tx, bus, pool)
                    done += 1
        except Exception:
            log.exception("could not generate the waiting pool for %s", row["job_id"])
            waiting += 1
    return {"generated": done, "waiting": waiting}
