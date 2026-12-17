"""Running resume analysis for one application, and storing what it found."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from hirevine_core.db import Tx
from hirevine_events import EventBus

from app.domain.clients import Services
from app.graphs import resume_analysis
from app.repo import screening as repo

log = logging.getLogger("hirevine.screening")


async def on_submitted(tx: Tx, bus: EventBus, services: Services, data: dict[str, Any],
                       workspace_id: uuid.UUID) -> None:
    """application.submitted: analyse the resume and publish stage.scored. Runs once per application.

    The model calls happen inside the consumer's transaction, so a crash rolls everything back (the inbox row
    too) and the event bus retries. A model that fails after its retries and fallback is not retried again:
    the stage goes to the manager as needs_review (model_failed)."""
    application_id = uuid.UUID(str(data["application_id"]))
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
    try:
        out = await resume_analysis.analyse(resume["lines"], criteria, hidden_text=resume["hidden_text"],
                                            known_names=names)
    except Exception:
        log.exception("resume analysis failed for %s", application_id)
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


async def _publish(tx: Tx, bus: EventBus, data: dict[str, Any], workspace_id: uuid.UUID, *, status: str,
                   score: float | None = None, reason: str | None = None) -> None:
    await bus.publish(tx, bus.event(
        "stage.scored", subject=data["application_id"], workspace_id=workspace_id,
        data={"application_id": data["application_id"], "listing_id": data["listing_id"],
              "node_type": "resume_analysis", "status": status, "score": score, "reason": reason}))
