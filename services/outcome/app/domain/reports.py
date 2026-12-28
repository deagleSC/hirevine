"""Freezing, drafting, editing and releasing a closed listing's outcomes (engineering design, Sequence 5).

1. `applications.settled`: compute the absolute and relative scores once and freeze them, with a message per active
   candidate (decision suggested: shortlisted if they reached the final step, else not selected), all pending.
2. `outcome.drafts.requested`: draft a batch of pending messages with `outcome_draft`, and ask again while any are
   left. When the last one is drafted, `outcome.ready` tells the hiring team.
3. The hiring team edits text and decisions (a changed decision is drafted again unless they wrote the text).
4. Release: every message becomes readable at once, in one transaction, and `outcome.released` goes out.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from hirevine_ai.budget import BudgetGate
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus
from hirevine_pipeline.definition import NODE_LABELS

from app.domain import scores
from app.domain.clients import Services
from app.graphs import outcome_draft
from app.repo import outcome as repo

log = logging.getLogger("hirevine.outcome")


def first_name(name: str) -> str:
    return (name or "").strip().split(" ")[0][:40] if name and name.strip() else ""


def candidates_of(rows: list[dict[str, Any]]) -> list[scores.Candidate]:
    return [scores.Candidate(
        application_id=str(r["application_id"]), candidate_id=str(r["candidate_id"]),
        candidate_name=r.get("candidate_name") or "", status=r["status"], resume_score=r.get("resume_score"),
        runs=[{"node_type": s["node_type"], "status": s["status"], "score": s.get("score")} for s in r["stages"]])
        for r in rows]


def applied_version(rows: list[dict[str, Any]]) -> int | None:
    versions = Counter(int(r["pipeline_version"]) for r in rows if r.get("pipeline_version"))
    return versions.most_common(1)[0][0] if versions else None


async def live(services: Services, listing_id: uuid.UUID, workspace_id: uuid.UUID
               ) -> tuple[dict[str, Any], list[scores.Result]]:
    """The scores as they stand while the listing is open: they move with every new score until the freeze."""
    rows = await services.snapshot(listing_id, workspace_id)
    listing = await services.listing(listing_id, applied_version(rows))
    if str(listing["workspace_id"]) != str(workspace_id):
        raise Problem(404, "not_found", "No such listing")
    return listing, scores.compute(listing["definition"], candidates_of(rows))


def stage_summary(result: scores.Result, definition: dict[str, Any]) -> list[dict[str, Any]]:
    """What the candidate sees of their steps: reached or not, never a score."""
    out = [{"node_type": s["node_type"], "label": s["label"], "reached": s["status"] != "not_reached"}
           for s in result.stages]
    if any(n["type"] == "outcome" for n in definition["nodes"]):
        out.append({"node_type": "outcome", "label": NODE_LABELS["outcome"], "reached": result.reached_final})
    return out


async def freeze(tx: Tx, bus: EventBus, services: Services, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
    """applications.settled: compute and freeze once. A listing nobody applied to has no outcome step."""
    if await repo.report(tx, listing_id) is not None:
        return
    rows = await services.snapshot(listing_id, workspace_id)
    listing = await services.listing(listing_id, applied_version(rows))
    results = scores.compute(listing["definition"], candidates_of(rows))
    active = [r for r in results if r.status == "active"]
    report = await repo.add_report(tx, {
        "job_id": listing_id, "workspace_id": workspace_id, "listing_title": listing["title"],
        "company": listing.get("company") or "", "pipeline_version": int(listing["version"]),
        "status": "open" if active else "empty", "nodes": scores.scored_nodes(listing["definition"]),
        "candidates": len(active)})
    if report is None:
        return
    for r in results:
        await repo.add_final(tx, {
            "application_id": uuid.UUID(r.application_id), "job_id": listing_id, "workspace_id": workspace_id,
            "candidate_id": uuid.UUID(r.candidate_id), "candidate_name": r.candidate_name, "status": r.status,
            "absolute": r.absolute, "coverage_done": r.coverage_done, "coverage_total": r.coverage_total,
            "stages": r.stages, "pool_key": r.pool_key, "pool_label": r.pool_label, "pool_size": r.pool_size,
            "rank": r.rank, "percentile": r.percentile, "reached_final": r.reached_final,
            "resume_score": r.resume_score, "suggested": r.suggested if r.status == "active" else None})
        if r.status != "active":
            continue
        await repo.add_message(tx, {
            "application_id": uuid.UUID(r.application_id), "job_id": listing_id, "workspace_id": workspace_id,
            "candidate_id": uuid.UUID(r.candidate_id), "listing_title": listing["title"],
            "company": listing.get("company") or "", "stage_summary": stage_summary(r, listing["definition"]),
            "decision": r.suggested, "status": "pending"})
    if active:
        await bus.publish(tx, bus.event("outcome.drafts.requested", subject=listing_id, workspace_id=workspace_id,
                                        data={"listing_id": listing_id}))
    log.info("froze outcomes for %s: %s candidates", listing_id, len(active))


# ---- drafting -------------------------------------------------------------------------------------


def draft_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Evidence as the drafting model sees it: the step's name and a strength word, never a number."""
    return [{"ref": i["ref"], "node_type": i["node_type"], "stage": NODE_LABELS.get(i["node_type"], i["node_type"]),
             "name": i["name"], "strength": i["strength"], "note": i.get("note", ""), "quotes": i.get("quotes", [])}
            for i in items]


async def _draft_one(services: Services, msg: dict[str, Any], final: dict[str, Any]) -> dict[str, Any]:
    reached = [s["node_type"] for s in msg["stage_summary"] if s["reached"] and s["node_type"] != "outcome"]
    items = draft_items(await services.evidence(msg["application_id"], reached)) if reached else []
    out = await outcome_draft.draft(
        title=msg["listing_title"], company=msg["company"], decision=msg["decision"],
        first_name=first_name(final["candidate_name"] if final else ""),
        stages=[{"label": s["label"], "reached": s["reached"]} for s in msg["stage_summary"]
                if s["node_type"] != "outcome"],
        items=items)
    return {"status": out["status"], "body": out["body"], "citations": out["citations"],
            "draft_flags": out["flags"], "decision": msg["decision"], "model_id": outcome_draft.model_label(),
            "prompt_version": outcome_draft.prompt_label()}


async def draft_batch(db: Database, bus: EventBus, services: Services, gate: BudgetGate | None,
                      listing_id: uuid.UUID, *, batch: int, concurrency: int) -> dict[str, int]:
    """Draft up to `batch` pending messages of a listing. Asks again while more are pending; when none are, the
    hiring team is told once. With the day's AI budget spent, nothing is drafted and the cron tries later."""
    async with db.transaction() as tx:
        report = await repo.report(tx, listing_id)
        if report is None or report["status"] != "open":
            return {"drafted": 0, "pending": 0}
        if gate is not None and not (status := await gate.check(report["workspace_id"])).allowed:
            log.info("outcome drafts for %s wait for the %s budget", listing_id, status.scope)
            return {"drafted": 0, "pending": await repo.pending_count(tx, listing_id)}
        claimed = await repo.claim_pending(tx, listing_id, batch)
        finals = {r["application_id"]: r for r in await repo.finals(tx, listing_id)}

    sem = asyncio.Semaphore(concurrency)

    async def one(msg: dict[str, Any]) -> tuple[uuid.UUID, dict[str, Any] | None]:
        async with sem:
            try:
                return msg["application_id"], await _draft_one(services, msg, finals.get(msg["application_id"]))
            except Exception:
                log.exception("outcome draft failed for %s", msg["application_id"])
                return msg["application_id"], None

    with metering() as meter:
        done = await asyncio.gather(*(one(m) for m in claimed))

    drafted = 0
    async with db.transaction() as tx:
        for application_id, fields in done:
            if fields is None:
                await repo.update_message(tx, application_id, {"claimed_at": None})
            elif await repo.save_draft(tx, application_id, fields):
                drafted += 1
        if meter.calls:
            await bus.publish(tx, bus.event("ai.usage.recorded", subject=listing_id,
                                            workspace_id=report["workspace_id"],
                                            data={"service": "outcome", "items": meter.items()}))
        pending = await repo.pending_count(tx, listing_id)
        if pending and drafted:
            await bus.publish(tx, bus.event("outcome.drafts.requested", subject=listing_id,
                                            workspace_id=report["workspace_id"], data={"listing_id": listing_id}))
        elif not pending and (ready := await repo.mark_ready(tx, listing_id)) is not None:
            await bus.publish(tx, bus.event("outcome.ready", subject=listing_id, workspace_id=report["workspace_id"],
                                            data={"listing_id": listing_id, "candidates": ready["candidates"]}))
    return {"drafted": drafted, "pending": pending}


async def draft_waiting(db: Database, bus: EventBus, services: Services, gate: BudgetGate | None, *, batch: int,
                        concurrency: int) -> dict[str, int]:
    """Cron: drafts left pending (the budget was spent, a model failed, or a run stopped)."""
    async with db.transaction() as tx:
        rows = await repo.listings_with_pending(tx)
    drafted = pending = 0
    for row in rows:
        out = await draft_batch(db, bus, services, gate, row["job_id"], batch=batch, concurrency=concurrency)
        drafted += out["drafted"]
        pending += out["pending"]
    return {"drafted": drafted, "pending": pending}


# ---- the hiring team's edits and the release ------------------------------------------------------


async def edit(tx: Tx, bus: EventBus, report: dict[str, Any], application_id: uuid.UUID, *,
               decision: str | None, body: str | None, actor_id: uuid.UUID) -> dict[str, Any]:
    """The hiring team's changes before release. Written text is kept as theirs (`edited`); a changed decision
    without new text is drafted again, since the old text was written for the other decision."""
    if report["status"] == "released":
        raise Problem(409, "already_released", "These outcomes are already released")
    msg = await repo.message(tx, application_id, for_update=True)
    if msg is None or msg["job_id"] != report["job_id"]:
        raise Problem(404, "not_found", "No outcome for this candidate")
    fields: dict[str, Any] = {}
    if body is not None:
        if not body.strip():
            raise Problem(422, "empty_message", "The message cannot be empty")
        fields.update(body=body.strip(), status="edited", edited_by=actor_id, edited_at=datetime.now(UTC),
                      claimed_at=None)
    if decision is not None and decision != msg["decision"]:
        fields["decision"] = decision
        if body is None:
            fields.update(status="pending", claimed_at=None)
    if not fields:
        return msg
    updated = await repo.update_message(tx, application_id, fields)
    assert updated is not None
    if fields.get("status") == "pending":
        await bus.publish(tx, bus.event("outcome.drafts.requested", subject=report["job_id"],
                                        workspace_id=report["workspace_id"], data={"listing_id": report["job_id"]}))
    return updated


async def redraft(tx: Tx, bus: EventBus, report: dict[str, Any], application_id: uuid.UUID) -> dict[str, Any]:
    if report["status"] == "released":
        raise Problem(409, "already_released", "These outcomes are already released")
    msg = await repo.message(tx, application_id, for_update=True)
    if msg is None or msg["job_id"] != report["job_id"]:
        raise Problem(404, "not_found", "No outcome for this candidate")
    updated = await repo.update_message(tx, application_id, {"status": "pending", "claimed_at": None})
    await bus.publish(tx, bus.event("outcome.drafts.requested", subject=report["job_id"],
                                    workspace_id=report["workspace_id"], data={"listing_id": report["job_id"]}))
    assert updated is not None
    return updated


def same_title(a: str, b: str) -> bool:
    return " ".join(a.split()).casefold() == " ".join(b.split()).casefold()


async def release(tx: Tx, bus: EventBus, listing_id: uuid.UUID, confirm_title: str, actor_id: uuid.UUID) -> int:
    """Every candidate's decision and feedback, readable at once (ADR 0004). Refused while a draft is pending, so no
    one is released with an empty message. The listing's title confirms it."""
    report = await repo.report(tx, listing_id, for_update=True)
    if report is None:
        raise Problem(409, "not_ready", "Outcomes are not ready yet",
                      detail="They are computed once every candidate's stage has ended.")
    if report["status"] == "released":
        raise Problem(409, "already_released", "These outcomes are already released")
    if report["status"] == "empty":
        raise Problem(409, "no_candidates", "No one applied, so there are no outcomes to release")
    if not same_title(confirm_title, report["listing_title"]):
        raise Problem(400, "confirm_mismatch", "Type the listing's title to release")
    if pending := await repo.pending_count(tx, listing_id):
        raise Problem(409, "drafts_pending", f"{pending} message{'' if pending == 1 else 's'} still being drafted",
                      detail="Release when every message is ready.", pending=pending)
    recipients = await repo.release(tx, listing_id, actor_id)
    await bus.publish(tx, bus.event("outcome.released", subject=listing_id, workspace_id=report["workspace_id"],
                                    data={"listing_id": listing_id,
                                          "recipients": [{"application_id": r["application_id"],
                                                          "candidate_id": r["candidate_id"]} for r in recipients]}))
    return len(recipients)
