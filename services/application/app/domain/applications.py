"""Applying, withdrawing and moving candidates through stages. Every status change goes through `move`,
which checks the state machine and writes the audit trail; events go out through the outbox in the same
transaction."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from hirevine_core.auth import Principal
from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.api import schemas
from app.domain import stages as sm
from app.repo import applications as repo

RUPEES_PER_LAKH = Decimal(100_000)


def lakhs(value: Decimal | None) -> Decimal | None:
    """CTC in lakhs per annum. Above 1,000 it was typed in rupees: convert."""
    if value is None:
        return None
    if value > 1000:
        return (value / RUPEES_PER_LAKH).quantize(Decimal("0.01"))
    return value


# ---- views ---------------------------------------------------------------------------------------


def _f(v: Any) -> float | None:
    return float(v) if v is not None else None


def stage_run(app: dict[str, Any], run: dict[str, Any]) -> schemas.StageRun:
    threshold = sm.threshold_of(app["stages"], run["node_type"])
    return schemas.StageRun(
        id=run["id"], node_type=run["node_type"], label=sm.node_label(run["node_type"]), status=run["status"],
        score=_f(run["score"]), ai_score=_f(run["ai_score"]), threshold=threshold,
        recommendation=run["recommendation"], reason=run["reason"], override_note=run["override_note"],
        overridden_at=run["overridden_at"], deadline=run["deadline"], decided_at=run["decided_at"],
        extensions=run["extensions"],
        extendable=run["node_type"] in sm.EXTENDABLE and run["extensions"] < sm.MAX_EXTENSIONS
        and run["status"] in ("invited", "missed"),
        scored_at=run["scored_at"], created_at=run["created_at"])


def current_run(runs: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The furthest stage the candidate has reached."""
    return max(runs, key=lambda r: r["position"]) if runs else None


def india_fields(app: dict[str, Any]) -> schemas.IndiaFields:
    return schemas.IndiaFields(**{k: app[k] for k in schemas.IndiaFields.model_fields})


def board_row(app: dict[str, Any], runs: list[dict[str, Any]]) -> schemas.BoardRow:
    cur = current_run(runs)
    resume = next((r for r in runs if r["node_type"] == "resume_analysis"), None)
    return schemas.BoardRow(
        application_id=app["id"], candidate_id=app["candidate_id"], candidate_name=app["candidate_name"],
        candidate_email=app["candidate_email"], status=app["status"], applied_at=app["created_at"],
        pipeline_version=app["pipeline_version"], resume_id=app["resume_id"],
        resume_score=_f(resume["score"]) if resume else None, current=stage_run(app, cur) if cur else None,
        fields=india_fields(app))


def queue_row(row: dict[str, Any]) -> schemas.QueueRow:
    return schemas.QueueRow(
        application_id=row["id"], candidate_name=row["candidate_name"], resume_score=_f(row["resume_score"]),
        current=schemas.QueueStage(node_type=row["node_type"], status=row["run_status"], score=_f(row["score"]),
                                   threshold=sm.threshold_of(row["stages"], row["node_type"]),
                                   recommendation=row["recommendation"]))


def candidate_view(app: dict[str, Any], runs: list[dict[str, Any]], existing: bool = False,
                   reply_by: date | None = None) -> schemas.CandidateApplication:
    by_type = {r["node_type"]: r for r in runs}
    released = app.get("outcome_released_at") is not None and app["status"] == "active"
    stages: list[schemas.CandidateStage] = []
    for s in app["stages"]:
        run = by_type.get(s["type"])
        if run is None:
            if app["status"] == "withdrawn":
                state, text = "withdrawn", "Withdrawn"
            elif released and s["type"] == "outcome":
                state, text = "done", "Decision released"
            elif released:
                state, text = "upcoming", "Not reached"
            else:
                state, text = "upcoming", "Not started"
            stages.append(schemas.CandidateStage(node_type=s["type"], label=sm.node_label(s["type"]), state=state,
                                                 status_text=text, deadline=None, minutes=s.get("minutes")))
            continue
        state, text = sm.candidate_status(run["status"], run["node_type"], released)
        stages.append(schemas.CandidateStage(node_type=run["node_type"], label=sm.node_label(run["node_type"]),
                                             state=state, status_text=text, deadline=run["deadline"],
                                             minutes=s.get("minutes")))
    cur = current_run(runs)
    current = next((s for s in stages if cur and s.node_type == cur["node_type"]), None)
    if released:
        current = next((s for s in stages if s.node_type == "outcome"), current)
    return schemas.CandidateApplication(
        id=app["id"], listing_id=app["job_id"], listing_title=app["listing_title"], company=app["company"],
        status=app["status"], applied_at=app["created_at"], current_stage=current, stages=stages, existing=existing,
        outcome_released=released, reply_by=None if released or app["status"] == "withdrawn" else reply_by)


# ---- moving a stage run --------------------------------------------------------------------------


async def move(tx: Tx, run: dict[str, Any], new: str, *, actor: str, actor_id: uuid.UUID | None,
               note: str | None = None, **fields: Any) -> dict[str, Any]:
    sm.check(run["status"], new)
    await repo.update_run(tx, run["id"], {"status": new, **fields})
    await repo.add_history(tx, run, new, actor=actor, actor_id=actor_id, note=note)
    return {**run, "status": new, **fields}


def _event_data(app: dict[str, Any], run: dict[str, Any]) -> dict[str, Any]:
    return {"stage_run_id": run["id"], "application_id": app["id"], "listing_id": app["job_id"],
            "candidate_id": app["candidate_id"], "node_type": run["node_type"]}


async def advance(tx: Tx, bus: EventBus, app: dict[str, Any], run: dict[str, Any], *, by: str,
                  actor_id: uuid.UUID | None, note: str | None = None) -> None:
    """scored → advanced, and the next node's run starts as invited (with its deadline)."""
    now = datetime.now(UTC)
    await move(tx, run, "advanced", actor="auto" if by == "auto" else "manager", actor_id=actor_id, note=note,
               decided_by=actor_id, decided_at=now)
    await bus.publish(tx, bus.event("stage.advanced", subject=run["id"], workspace_id=app["workspace_id"],
                                    data=_event_data(app, run) | {"by": by,
                                                                  "recommendation": run.get("recommendation")}))
    nxt = sm.next_node(app["stages"], run["node_type"])
    if nxt is None:
        return
    days = nxt.get("deadline_days")
    deadline = now + timedelta(days=days) if days and nxt["type"] != "outcome" else None
    new = await repo.add_run(tx, app=app, node_type=nxt["type"], position=run["position"] + 1, status="invited",
                             deadline=deadline)
    if new is None:  # already invited (a repeated decision)
        return
    await repo.add_history(tx, new, "invited", actor="system", actor_id=None, from_status="")
    await bus.publish(tx, bus.event("stage.invited", subject=new["id"], workspace_id=app["workspace_id"],
                                    data=_event_data(app, new) | {"deadline": deadline,
                                                                  "pipeline_version": app["pipeline_version"]}))


async def stop(tx: Tx, bus: EventBus, app: dict[str, Any], run: dict[str, Any], *, actor_id: uuid.UUID,
               note: str | None = None) -> None:
    await move(tx, run, "stopped", actor="manager", actor_id=actor_id, note=note, decided_by=actor_id,
               decided_at=datetime.now(UTC))
    await bus.publish(tx, bus.event("stage.stopped", subject=run["id"], workspace_id=app["workspace_id"],
                                    data=_event_data(app, run) | {"by": "manager",
                                                                  "recommendation": run.get("recommendation")}))


async def on_scored(tx: Tx, bus: EventBus, data: dict[str, Any]) -> None:
    """stage.scored: record the score and the recommendation; auto-advance when the node allows it. Events
    for runs that already moved on (or were withdrawn) are ignored, so a late or repeated event can't move a
    candidate backwards."""
    application_id = uuid.UUID(str(data["application_id"]))
    app = await repo.get(tx, application_id)
    if app is None:
        return
    run = await repo.run_for(tx, application_id, data["node_type"], for_update=True)
    if run is None or run["status"] not in ("invited", "in_progress", "submitted"):
        return
    now = datetime.now(UTC)
    if data["status"] == "needs_review":
        await move(tx, run, "failed", actor="system", actor_id=None, note=data.get("reason"),
                   reason=data.get("reason") or "not_scored")
        return
    score = round(float(data["score"]), 1)
    node = sm.node_of(app["stages"], run["node_type"])
    rec = sm.recommend(score, node.get("threshold"))
    run = await move(tx, run, "scored", actor="system", actor_id=None, score=score, ai_score=score,
                     recommendation=rec, scored_at=now, reason=None)
    closed = await repo.closure(tx, app["job_id"]) is not None
    if rec == "advance" and node.get("auto_advance") and app["status"] == "active" and not closed:
        await advance(tx, bus, app, run, by="auto", actor_id=None, note="Auto-advance: at or above the threshold")


async def on_started(tx: Tx, data: dict[str, Any]) -> None:
    """stage.started: the candidate started a timed node (invited → in_progress). A late event for a run that
    already moved on is ignored."""
    run = await repo.run_for(tx, uuid.UUID(str(data["application_id"])), data["node_type"], for_update=True)
    if run is None or run["status"] != "invited":
        return
    await move(tx, run, "in_progress", actor="candidate", actor_id=run["candidate_id"])


async def on_submitted(tx: Tx, data: dict[str, Any]) -> None:
    """stage.submitted: the candidate handed the node in, or its time ran out (invited or in_progress →
    submitted). Arriving after stage.scored (events aren't ordered), it does nothing."""
    run = await repo.run_for(tx, uuid.UUID(str(data["application_id"])), data["node_type"], for_update=True)
    if run is None or run["status"] not in ("invited", "in_progress"):
        return
    by = data.get("by")
    await move(tx, run, "submitted", actor="system" if by == "timeout" else "candidate",
               actor_id=None if by == "timeout" else run["candidate_id"],
               note="Time ran out: the saved answers were submitted" if by == "timeout" else None)


async def mark_missed(tx: Tx, limit: int = 200) -> int:
    """Invited runs whose deadline passed without a start or a submission become missed. The manager can
    still stop them; nothing is decided automatically."""
    rows = await repo.overdue_invites(tx, limit)
    for run in rows:
        await move(tx, run, "missed", actor="system", actor_id=None, note="The deadline passed")
    return len(rows)


async def extend(tx: Tx, bus: EventBus, app: dict[str, Any], run: dict[str, Any], body: schemas.Extension,
                 actor_id: uuid.UUID) -> None:
    """More time on a take-home, once per candidate: the deadline moves to `days` from now (or from the current
    deadline, if that is later) and a missed run opens again. The candidate and the assessment service hear."""
    if run["node_type"] not in sm.EXTENDABLE:
        raise Problem(409, "not_extendable", "Only a take-home's deadline can be extended")
    if run["extensions"] >= sm.MAX_EXTENSIONS:
        raise Problem(409, "already_extended", "This candidate already had their one extension")
    if run["status"] not in ("invited", "missed"):
        raise Problem(409, "not_extendable", "Only an open or missed take-home can be extended")
    now = datetime.now(UTC)
    base = max(now, run["deadline"]) if run["deadline"] and run["status"] == "invited" else now
    deadline = base + timedelta(days=body.days)
    note = f"Deadline extended by {body.days} day{'' if body.days == 1 else 's'}"
    if body.note:
        note += f": {body.note}"
    await move(tx, run, "invited", actor="manager", actor_id=actor_id, note=note, deadline=deadline,
               extensions=run["extensions"] + 1)
    await bus.publish(tx, bus.event("stage.extended", subject=run["id"], workspace_id=app["workspace_id"],
                                    data=_event_data(app, run) | {"deadline": deadline}))


async def override(tx: Tx, run: dict[str, Any], app: dict[str, Any], body: schemas.Override,
                   actor_id: uuid.UUID) -> None:
    node = sm.node_of(app["stages"], run["node_type"])
    await move(tx, run, "scored", actor="manager", actor_id=actor_id,
               note=f"Score {_fmt(run['score'])} → {body.score:g}: {body.note}",
               score=Decimal(str(round(body.score, 1))), recommendation=sm.recommend(body.score, node.get("threshold")),
               override_note=body.note, overridden_by=actor_id, overridden_at=datetime.now(UTC),
               scored_at=run["scored_at"] or datetime.now(UTC))


def _fmt(v: Any) -> str:
    return "none" if v is None else f"{float(v):g}"


async def withdraw(tx: Tx, bus: EventBus, app: dict[str, Any], *, actor: str, actor_id: uuid.UUID | None) -> None:
    if app["status"] == "withdrawn":
        return
    for run in await repo.runs_for(tx, [app["id"]]):
        if run["status"] in sm.OPEN:
            await move(tx, run, "withdrawn", actor=actor, actor_id=actor_id)
    await repo.set_status(tx, app["id"], "withdrawn")
    await repo.withdraw_consents(tx, app["id"])
    await bus.publish(tx, bus.event("application.withdrawn", subject=app["id"], workspace_id=app["workspace_id"],
                                    data={"application_id": app["id"], "listing_id": app["job_id"],
                                          "candidate_id": app["candidate_id"]}))


def require_candidate(principal: Principal, app: dict[str, Any] | None) -> dict[str, Any]:
    if app is None or app["candidate_id"] != principal.user_id:
        raise Problem(404, "not_found", "No such application")
    return app
