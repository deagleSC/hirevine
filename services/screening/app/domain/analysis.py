"""Running resume analysis for one application, and storing what it found."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from hirevine_ai.budget import BudgetGate
from hirevine_ai.embeddings import embedder
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_events import EventBus

from app.domain.clients import Services
from app.graphs import resume_analysis
from app.repo import screening as repo

log = logging.getLogger("hirevine.screening")


async def on_submitted(tx: Tx, bus: EventBus, services: Services, data: dict[str, Any],
                       workspace_id: uuid.UUID, gate: BudgetGate | None = None) -> None:
    """application.submitted: analyse the resume and publish stage.scored. Runs once per application.

    The model calls happen inside the consumer's transaction, so a crash rolls everything back (the inbox row
    too) and the event bus retries. A model that fails after its retries and fallback is not retried again:
    the stage goes to the manager as needs_review (model_failed)."""
    application_id = uuid.UUID(str(data["application_id"]))
    if gate is not None and not (status := await gate.check(workspace_id)).allowed:
        # Today's AI budget is spent: the analysis waits (the candidate sees "Under review") and the
        # resume-waiting-analyses cron starts it once the budget allows.
        log.info("analysis of %s waits for the %s budget", application_id, status.scope)
        await repo.defer_analysis(tx, application_id, workspace_id, data)
        return
    if not await repo.start_analysis(tx, data, workspace_id):
        return
    resume = await repo.resume(tx, uuid.UUID(str(data["resume_id"])), with_text=True)

    async def needs_review(reason: str) -> None:
        await repo.finish_analysis(tx, application_id, {"status": "needs_review", "reason": reason})
        await _publish(tx, bus, data, workspace_id, status="needs_review", reason=reason)

    if resume is None or resume["status"] != "ready" or not resume.get("lines"):
        await needs_review("missing_resume" if resume is None else "unreadable")
        return
    criteria = await services.criteria(uuid.UUID(str(data["listing_id"])), int(data["pipeline_version"]))
    names = await services.names(uuid.UUID(str(data["candidate_id"])))
    with metering() as meter:
        try:
            out = await resume_analysis.analyse(resume["lines"], criteria, hidden_text=resume["hidden_text"],
                                                known_names=names)
        except Exception:
            out = None
            log.exception("resume analysis failed for %s", application_id)
        if out is not None:
            out["chunks"] = await embed_chunks(out["chunks"])
    if meter.calls:  # failed calls cost money too
        await bus.publish(tx, bus.event("ai.usage.recorded", subject=application_id, workspace_id=workspace_id,
                                        data={"service": "screening", "items": meter.items()}))
    if out is None:
        await needs_review("model_failed")
        return

    await repo.finish_analysis(tx, application_id, {
        "status": "scored", "score": out["score"], "criteria": out["evidence"], "flags": out["flags"],
        "injection_flags": out["injection_flags"], "redaction_counts": out["redaction_counts"],
        "redacted_lines": out["redacted"], "profile": out.get("profile"), "summary": out["summary"],
        "language": out["language"], "model_id": resume_analysis.model_label(),
        "prompt_version": resume_analysis.prompt_label(), "scored_at": datetime.now(UTC)})
    await repo.add_chunks(tx, application_id, workspace_id, out["chunks"])
    await _publish(tx, bus, data, workspace_id, status="scored", score=out["score"])


async def embed_chunks(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Add an embedding to each chunk for the interview's retrieval. Never fails the analysis: without
    vectors, the search ranks the chunks by words."""
    if not chunks:
        return chunks
    try:
        e = embedder()
        vectors = await e.aembed_documents([c["text"] for c in chunks])
        return [c | {"embedding": v, "embedding_model": e.model} for c, v in zip(chunks, vectors, strict=True)]
    except Exception as exc:
        log.warning("could not embed resume chunks (%s); search falls back to words", exc)
        return chunks


async def _publish(tx: Tx, bus: EventBus, data: dict[str, Any], workspace_id: uuid.UUID, *, status: str,
                   score: float | None = None, reason: str | None = None) -> None:
    await bus.publish(tx, bus.event(
        "stage.scored", subject=data["application_id"], workspace_id=workspace_id,
        data={"application_id": data["application_id"], "listing_id": data["listing_id"],
              "node_type": "resume_analysis", "status": status, "score": score, "reason": reason}))


async def resume_waiting(db: Database, bus: EventBus, services: Services, gate: BudgetGate,
                         limit: int = 50) -> dict[str, int]:
    """Cron: start analyses that were waiting for the budget, oldest first, while it allows. Each one runs
    in its own transaction; one that fails stays waiting for the next run."""
    started = waiting = 0
    async with db.transaction() as tx:
        rows = await repo.waiting_analyses(tx, limit)
    blocked: set[uuid.UUID] = set()
    for row in rows:
        ws = row["workspace_id"]
        if ws in blocked or not (await gate.check(ws)).allowed:
            blocked.add(ws)
            waiting += 1
            continue
        try:
            async with db.transaction() as tx:
                if await repo.claim_waiting(tx, row["application_id"]):
                    await on_submitted(tx, bus, services, row["data"], ws)
                    started += 1
        except Exception:
            log.exception("could not start the waiting analysis of %s", row["application_id"])
            waiting += 1
    return {"started": started, "waiting": waiting}
