"""One candidate's timed attempt: prepared at the invite, started by the candidate, autosaved, submitted by
the candidate or at time-out, then graded.

The timer is `deadline_at` on the server (started_at + the node's time limit). Saves count until the deadline
plus a short grace for answers already on their way. Past that, the attempt is submitted with what was saved:
by the minute cron, or at once by any read or save that notices first. Starting again after a reload or a lost
connection returns the same attempt with its saved answers and the time left, so a candidate resumes where
they were.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from hirevine_ai.budget import BudgetGate
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.domain import pools
from app.domain.clients import Services
from app.domain.draw import draw
from app.graphs import oa_grade
from app.repo import assessment as repo

log = logging.getLogger("hirevine.assessment")

NODE = "online_assessment"


def now() -> datetime:
    return datetime.now(UTC)


def _event_data(a: dict[str, Any]) -> dict[str, Any]:
    return {"stage_run_id": a["stage_run_id"], "application_id": a["application_id"], "listing_id": a["job_id"],
            "node_type": NODE}


# ---- the invite -----------------------------------------------------------------------------------


async def prepare(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, data: dict[str, Any],
                  workspace_id: uuid.UUID) -> None:
    """stage.invited for an online assessment: create the attempt and draw its questions. Runs once per stage
    run. When the pool can't be made (the checks kept too few questions) the stage goes to the manager as
    needs_review; when it waits for the AI budget, the questions are drawn once it is ready."""
    listing_id = uuid.UUID(str(data["listing_id"]))
    version = data.get("pipeline_version")
    if version is None:
        version = int((await services.listing(listing_id))["version"])
    pool = await pools.ensure_pool(tx, bus, services, gate, listing_id=listing_id, version=int(version),
                                   workspace_id=workspace_id)
    if pool is None:
        log.warning("invited to an online assessment, but version %s of %s has none", version, listing_id)
        return
    deadline = data.get("deadline")
    attempt = await repo.add_attempt(tx, {
        "stage_run_id": data["stage_run_id"], "application_id": data["application_id"], "workspace_id": workspace_id,
        "job_id": listing_id, "candidate_id": data["candidate_id"], "pipeline_version": int(version),
        "time_limit_minutes": int(pool["config"]["time_limit_minutes"]),
        "window_closes_at": datetime.fromisoformat(str(deadline)) if deadline else None})
    if attempt is None:
        return  # a repeated invite
    await fill(tx, bus, attempt, pool)


async def fill(tx: Tx, bus: EventBus, attempt: dict[str, Any], pool: dict[str, Any]) -> dict[str, Any]:
    """Draw the attempt's questions from a ready pool; a failed pool sends the stage to the manager."""
    if attempt["question_ids"] or attempt["status"] != "invited":
        return attempt
    if pool["status"] == "failed":
        attempt = await repo.update_attempt(tx, attempt["id"], {"status": "needs_review", "reason": "no_questions"})
        await _scored(tx, bus, attempt, status="needs_review", reason="no_questions")
        return attempt
    if pool["status"] != "ready":
        return attempt
    cfg = pool["config"]
    chosen = draw(await repo.pool_questions(tx, attempt["job_id"], attempt["pipeline_version"]),
                  question_count=cfg["question_count"], mcq_share=cfg["mcq_share"], difficulty=cfg["difficulty"],
                  seed=str(attempt["stage_run_id"]))
    return await repo.update_attempt(tx, attempt["id"], {"question_ids": [str(q["id"]) for q in chosen]})


async def fill_waiting(tx: Tx, bus: EventBus, pool: dict[str, Any]) -> None:
    rows = await tx.fetch_all("select id from attempts where job_id = :j and pipeline_version = :v "
                              "and status = 'invited' and question_ids = '[]'",
                              {"j": pool["job_id"], "v": pool["pipeline_version"]})
    for r in rows:
        a = await repo.attempt(tx, r["id"], for_update=True)
        if a is not None:
            await fill(tx, bus, a, pool)


# ---- the candidate --------------------------------------------------------------------------------


def time_up(a: dict[str, Any], grace: int, at: datetime | None = None) -> bool:
    return a["status"] == "in_progress" and (at or now()) > a["deadline_at"] + timedelta(seconds=grace)


def window_closed(a: dict[str, Any], at: datetime | None = None) -> bool:
    return a["window_closes_at"] is not None and (at or now()) > a["window_closes_at"]


def is_settled(a: dict[str, Any], grace: int) -> bool:
    """Whether `settle` would leave the attempt as it is, so showing it needs no lock."""
    return not time_up(a, grace) and not (a["status"] == "invited" and window_closed(a))


async def settle(tx: Tx, bus: EventBus, a: dict[str, Any], grace: int) -> dict[str, Any]:
    """Bring an attempt up to date before it is shown or changed: submit it if its time ran out, and mark it
    missed if its window to start closed."""
    if time_up(a, grace):
        return await submit(tx, bus, a, by="timeout")
    if a["status"] == "invited" and window_closed(a):
        return await repo.update_attempt(tx, a["id"], {"status": "missed"})
    return a


async def start(tx: Tx, bus: EventBus, a: dict[str, Any], grace: int) -> dict[str, Any]:
    """Start the timer, or return the running attempt (a reload or reconnect resumes it)."""
    a = await settle(tx, bus, a, grace)
    if a["status"] == "in_progress":
        return await repo.update_attempt(tx, a["id"], {"resumes": a["resumes"] + 1})
    if a["status"] != "invited":
        return a
    if not a["question_ids"]:
        raise Problem(409, "not_ready", "Your assessment is still being prepared. Please try again in a few minutes.")
    started = now()
    a = await repo.update_attempt(tx, a["id"], {
        "status": "in_progress", "started_at": started,
        "deadline_at": started + timedelta(minutes=a["time_limit_minutes"])})
    await bus.publish(tx, bus.event("stage.started", subject=a["stage_run_id"], workspace_id=a["workspace_id"],
                                    data=_event_data(a) | {"deadline_at": a["deadline_at"]}))
    return a


async def save(tx: Tx, bus: EventBus, a: dict[str, Any], items: list[dict[str, Any]], grace: int,
               questions: list[dict[str, Any]]) -> tuple[dict[str, Any], list[str] | None]:
    """Autosave answers. Returns the attempt and the question ids whose save was kept (a stale save, older
    than one already stored, is skipped), or None when the attempt is no longer open: the caller commits (a
    time-out submit included) and then refuses with `closed_problem`."""
    a = await settle(tx, bus, a, grace)
    if a["status"] != "in_progress":
        return a, None
    by_id = {str(q["id"]): q for q in questions}
    kept: list[str] = []
    for it in items:
        q = by_id.get(str(it["question_id"]))
        if q is None:
            raise Problem(422, "unknown_question", "That question is not in your assessment")
        choice, text = it.get("choice"), it.get("text")
        if q["kind"] == "mcq":
            if choice is not None and not 0 <= choice < len(q["options"]):
                raise Problem(422, "bad_choice", "Select one of the options")
            text = None
        else:
            choice = None
        if await repo.save_answer(tx, a, str(q["id"]), choice=choice, text=text, seq=int(it["seq"])):
            kept.append(str(q["id"]))
    return a, kept


def closed_problem(a: dict[str, Any]) -> Problem:
    if a["submitted_by"] == "timeout":
        return Problem(409, "time_up", "Time is up: your saved answers were submitted.", attempt_status=a["status"])
    return Problem(409, "not_in_progress", "This assessment is not open.", attempt_status=a["status"])


async def submit(tx: Tx, bus: EventBus, a: dict[str, Any], *, by: str) -> dict[str, Any]:
    """in_progress → submitted, once. Grading starts from the stage.submitted event."""
    if a["status"] != "in_progress":
        return a
    a = await repo.update_attempt(tx, a["id"], {"status": "submitted", "submitted_at": now(), "submitted_by": by})
    await bus.publish(tx, bus.event("stage.submitted", subject=a["stage_run_id"], workspace_id=a["workspace_id"],
                                    data=_event_data(a) | {"by": by}))
    return a


async def submit_expired(db: Database, bus: EventBus, grace: int) -> dict[str, int]:
    """Cron, every 30 minutes: submit every attempt whose time ran out with the answers saved so far."""
    submitted = 0
    async with db.transaction() as tx:
        rows = await repo.expired_attempts(tx, grace)
    for row in rows:
        try:
            async with db.transaction() as tx:
                a = await repo.attempt(tx, row["id"], for_update=True)
                if a is not None and time_up(a, grace):
                    await submit(tx, bus, a, by="timeout")
                    submitted += 1
        except Exception:
            log.exception("could not submit the expired attempt %s", row["id"])
    return {"submitted": submitted}


async def close(tx: Tx, application_id: uuid.UUID) -> None:
    """The candidate withdrew: an attempt not yet submitted closes, and its timer no longer matters."""
    a = await repo.attempt_for_application(tx, application_id, for_update=True)
    if a is not None and a["status"] in ("invited", "in_progress"):
        await repo.update_attempt(tx, a["id"], {"status": "closed"})


# ---- grading --------------------------------------------------------------------------------------


async def grade(tx: Tx, bus: EventBus, gate: BudgetGate | None, attempt_id: uuid.UUID) -> None:
    """Grade a submitted attempt and publish stage.scored. Multiple choice needs no model; when open answers
    need one and the day's AI budget is spent, the attempt waits and the grade-waiting cron grades it later."""
    a = await repo.attempt(tx, attempt_id, for_update=True)
    if a is None or a["status"] != "submitted":
        return
    questions = await repo.questions_by_id(tx, list(a["question_ids"]))
    saved = {str(r["question_id"]): {"choice": r["choice"], "text": r["text"]} for r in await repo.answers(tx, a["id"])}
    needs_model = any(q["kind"] == "open" and (saved.get(str(q["id"])) or {}).get("text") for q in questions)
    if needs_model and gate is not None and not (status := await gate.check(a["workspace_id"])).allowed:
        log.info("grading %s waits for the %s budget", attempt_id, status.scope)
        await repo.update_attempt(tx, a["id"], {"reason": "waiting_budget"})
        return
    with metering() as meter:
        try:
            out = await oa_grade.grade([dict(q) for q in questions], saved)
        except Exception:
            out = None
            log.exception("grading failed for %s", attempt_id)
    if meter.calls:
        await bus.publish(tx, bus.event("ai.usage.recorded", subject=a["application_id"],
                                        workspace_id=a["workspace_id"],
                                        data={"service": "assessment", "items": meter.items()}))
    if out is not None and "not_graded" in out["flags"]:
        out = None  # an answer the model never managed to grade would score 0 unfairly: a person scores it
    if out is None:
        a = await repo.update_attempt(tx, a["id"], {"status": "needs_review", "reason": "model_failed"})
        await _scored(tx, bus, a, status="needs_review", reason="model_failed")
        return
    a = await repo.update_attempt(tx, a["id"], {
        "status": "graded", "score": out["score"], "grade": {**out["summary"], "results": out["results"]},
        "flags": out["flags"], "reason": None, "model_id": oa_grade.model_label() if needs_model else None,
        "prompt_version": oa_grade.prompt_label(), "graded_at": now()})
    await _scored(tx, bus, a, status="scored", score=out["score"])


async def grade_waiting(db: Database, bus: EventBus, gate: BudgetGate) -> dict[str, int]:
    """Cron: grade attempts submitted more than five minutes ago and still ungraded (the budget was spent, or
    a grading run never finished), each in its own transaction."""
    graded = waiting = 0
    async with db.transaction() as tx:
        rows = await repo.ungraded_attempts(tx, older_than_seconds=300)
    for row in rows:
        try:
            async with db.transaction() as tx:
                await grade(tx, bus, gate, row["id"])
                after = await repo.attempt(tx, row["id"])
                if after and after["status"] == "submitted":
                    waiting += 1
                else:
                    graded += 1
        except Exception:
            log.exception("could not grade the waiting attempt %s", row["id"])
            waiting += 1
    return {"graded": graded, "waiting": waiting}


async def _scored(tx: Tx, bus: EventBus, a: dict[str, Any], *, status: str, score: float | None = None,
                  reason: str | None = None) -> None:
    await bus.publish(tx, bus.event("stage.scored", subject=a["application_id"], workspace_id=a["workspace_id"],
                                    data=_event_data(a) | {"status": status, "score": score, "reason": reason}))
