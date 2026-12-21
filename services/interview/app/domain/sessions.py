"""One candidate's AI interview: prepared at the invite (plan and session), started by the candidate in voice or
typed mode, run turn by turn by the interviewer graph, ended by the interviewer, the candidate or the clock, and
then scored.

The clock is `ends_at` on the server (started_at + the node's duration). It never pauses: a reload, a dropped
voice connection or a switch to typing resumes the same session with its transcript and the time left. An answer
already on its way when time runs out still counts within a short grace; past that the session is submitted with
the transcript so far, by the minute cron or by any request that notices first. Voice and typed interviews share
everything here: the voice agent posts the candidate's transcribed words to the same `answer` the typed page uses.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from hirevine_ai.budget import BudgetExceeded, BudgetGate
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.config import Settings
from app.domain.clients import Services, criteria_of, interview_node
from app.domain.voice import room_name
from app.graphs import interview_plan, interview_score, interviewer
from app.repo import interview as repo

log = logging.getLogger("hirevine.interview")

NODE = "ai_interview"
MAX_ANSWER_CHARS = 4000


def now() -> datetime:
    return datetime.now(UTC)


def _event_data(s: dict[str, Any]) -> dict[str, Any]:
    return {"stage_run_id": s["stage_run_id"], "application_id": s["application_id"], "listing_id": s["job_id"],
            "node_type": NODE}


async def _usage(tx: Tx, bus: EventBus, s: dict[str, Any], items: list[dict[str, Any]]) -> None:
    await bus.publish(tx, bus.event("ai.usage.recorded", subject=s["application_id"], workspace_id=s["workspace_id"],
                                    data={"service": "interview", "items": items}))


# ---- the invite: session and plan -----------------------------------------------------------------


async def prepare(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, data: dict[str, Any],
                  workspace_id: uuid.UUID) -> None:
    """stage.invited for an AI interview: create the session and build its plan, once per stage run. The plan
    uses the model when the day's AI budget allows, and the focus areas alone when it doesn't."""
    listing_id = uuid.UUID(str(data["listing_id"]))
    listing = await services.listing(listing_id, data.get("pipeline_version"))
    node = interview_node(listing)
    if node is None:
        log.warning("invited to an AI interview, but version %s of %s has none", data.get("pipeline_version"),
                    listing_id)
        return
    deadline = data.get("deadline")
    s = await repo.add_session(tx, {
        "stage_run_id": data["stage_run_id"], "application_id": data["application_id"], "workspace_id": workspace_id,
        "job_id": listing_id, "candidate_id": data["candidate_id"],
        "pipeline_version": int(data.get("pipeline_version") or listing["version"]),
        "duration_minutes": int(node.get("duration_minutes") or 20),
        "window_closes_at": datetime.fromisoformat(str(deadline)) if deadline else None})
    if s is None:
        return  # a repeated invite
    await build_plan(tx, bus, services, gate, s, listing, node)


async def build_plan(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, s: dict[str, Any],
                     listing: dict[str, Any], node: dict[str, Any]) -> dict[str, Any] | None:
    application_id = s["application_id"]
    focus = list(node.get("focus_areas") or [])
    evidence = await services.evidence(application_id)
    criteria = [{"name": c.get("name", ""), "score": c.get("score"), "verified": c.get("verified", True),
                 "weight": c.get("weight", 3)} for c in (evidence or {}).get("criteria", []) if c.get("name")]
    if not criteria:
        criteria = [{"name": c["name"], "score": None, "weight": c.get("weight", 3)} for c in criteria_of(listing)]
    topics = (focus + [c["name"] for c in criteria if c["name"] not in focus])[:6]
    excerpts: list[dict[str, Any]] = []
    for topic in topics:
        for e in await services.resume_search(application_id, [topic], k=1,
                                              exclude=[x["idx"] for x in excerpts]):
            excerpts.append({"idx": e["idx"], "text": e["text"], "area": topic})
    use_model = gate is None or (await gate.check(s["workspace_id"])).allowed
    with metering() as meter:
        out = await interview_plan.plan(
            title=listing["title"], description=listing.get("description", ""), focus_areas=focus,
            context=node.get("context", ""), criteria=criteria, excerpts=excerpts,
            duration=s["duration_minutes"], use_model=use_model)
    if meter.calls:
        await _usage(tx, bus, s, meter.items())
    return await repo.save_plan(tx, {
        "stage_run_id": s["stage_run_id"], "application_id": application_id, "workspace_id": s["workspace_id"],
        "job_id": s["job_id"], "pipeline_version": s["pipeline_version"], "status": out["status"],
        "themes": out["themes"], "context": out["context_clean"], "context_flags": out["context_flags"],
        "title": listing["title"],
        "model_id": interview_plan.model_label() if out["status"] == "ready" else None,
        "prompt_version": interview_plan.prompt_label()})


# ---- the candidate --------------------------------------------------------------------------------


def time_up(s: dict[str, Any], grace: int, at: datetime | None = None) -> bool:
    return s["status"] == "in_progress" and (at or now()) > s["ends_at"] + timedelta(seconds=grace)


def window_closed(s: dict[str, Any], at: datetime | None = None) -> bool:
    return s["window_closes_at"] is not None and (at or now()) > s["window_closes_at"]


async def settle(tx: Tx, bus: EventBus, s: dict[str, Any], grace: int) -> dict[str, Any]:
    """Bring a session up to date before it is shown or changed: submit it if its time ran out, and mark it
    missed if its window to start closed."""
    if time_up(s, grace):
        return await submit(tx, bus, s, by="timeout", reason="time_up")
    if s["status"] == "invited" and window_closed(s):
        return await repo.update_session(tx, s["id"], {"status": "missed"})
    return s


def elapsed(s: dict[str, Any], at: datetime | None = None) -> float:
    return max(0.0, ((at or now()) - s["started_at"]).total_seconds())


async def _interviewer_turn(tx: Tx, bus: EventBus, services: Services, settings: Settings, s: dict[str, Any],
                            plan: dict[str, Any], turns: list[dict[str, Any]], *, opening: bool = False
                            ) -> tuple[dict[str, Any], dict[str, Any], bool]:
    """Run the interviewer, store its turn and progress. Returns (session, turn, done)."""
    at = elapsed(s)

    async def retrieve(queries: list[str], used: list[int]) -> list[dict[str, Any]]:
        return await services.resume_search(s["application_id"], queries, k=2, exclude=used)

    with metering() as meter:
        out = await interviewer.next_turn({
            "title": plan["title"], "themes": list(plan["themes"]), "context": plan["context"],
            "turns": [{"speaker": t["speaker"], "kind": t["kind"], "text": t["text"], "theme_id": t["theme_id"]}
                      for t in turns],
            "progress": dict(s["state"] or {}), "elapsed_s": at, "duration_s": s["duration_minutes"] * 60,
            "wrap_up_s": settings.wrap_up_seconds, "opening": opening, "duration_minutes": s["duration_minutes"]},
            retrieve)
    if meter.calls:
        await _usage(tx, bus, s, meter.items())
    ordinal = (turns[-1]["ordinal"] + 1) if turns else 1
    turn = await repo.add_turn(tx, s, ordinal=ordinal, speaker="interviewer", kind=out["kind"], text=out["text"],
                               theme_id=out.get("theme_id"), excerpts=out.get("excerpt_ids"),
                               fallback=bool(out.get("fallback")))
    s = await repo.update_session(tx, s["id"], {"state": {**(s["state"] or {}), **interviewer.advance(
        s["state"] or {}, out, at)}})
    return s, turn, bool(out.get("done"))


async def start(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, settings: Settings,
                s: dict[str, Any], *, mode: str, device_check: dict[str, Any] | None = None) -> dict[str, Any]:
    """Start the interview, or rejoin the running one (a reload, a dropped connection, or a switch between voice
    and typing). The clock starts on the first start and never pauses."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if mode == "voice" and not settings.voice_enabled:
        raise Problem(409, "voice_unavailable", "Voice interviews aren't available right now. You can type instead.")
    if s["status"] == "in_progress":
        fields: dict[str, Any] = {"rejoins": s["rejoins"] + 1}
        if mode != s["mode"]:
            fields |= {"mode": mode, "mode_switches": s["mode_switches"] + 1}
        if device_check:
            fields["device_check"] = device_check
        return await repo.update_session(tx, s["id"], fields)
    if s["status"] != "invited":
        return s
    if window_closed(s):
        return await repo.update_session(tx, s["id"], {"status": "missed"})
    plan = await repo.plan(tx, s["stage_run_id"])
    if plan is None:
        raise Problem(409, "not_ready", "Your interview is still being prepared. Try again in a minute.")
    if gate is not None and not (status := await gate.check(s["workspace_id"])).allowed:
        raise BudgetExceeded(status)
    started = now()
    s = await repo.update_session(tx, s["id"], {
        "status": "in_progress", "mode": mode, "started_at": started,
        "ends_at": started + timedelta(minutes=s["duration_minutes"]), "room_name": room_name(s["id"]),
        "device_check": device_check})
    await bus.publish(tx, bus.event("stage.started", subject=s["stage_run_id"], workspace_id=s["workspace_id"],
                                    data=_event_data(s) | {"deadline_at": s["ends_at"], "mode": mode}))
    s, _, _ = await _interviewer_turn(tx, bus, services, settings, s, plan, [], opening=True)
    return s


async def answer(tx: Tx, bus: EventBus, services: Services, settings: Settings, s: dict[str, Any], text: str, *,
                 question: int | None = None) -> tuple[dict[str, Any], str]:
    """The candidate answered the current question (typed, or transcribed by the voice agent): store it and the
    interviewer's next turn. Returns the session and what happened: `next`, `done` (the interviewer wrapped up),
    `replay` (this answer was already stored: a retried request) or `closed` (the interview isn't running; the
    caller commits a time-out submit, then refuses).

    `question` is the ordinal of the question being answered (the typed page sends it, so a retry after a lost
    response doesn't count twice). The voice agent leaves it out: speech answers whatever was asked last."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if s["status"] != "in_progress":
        return s, "closed"
    turns = await repo.turns(tx, s["id"])
    last = turns[-1]
    if last["speaker"] == "interviewer" and last["kind"] == "closing":
        return s, "done"
    if question is not None and question != last["ordinal"]:
        if any(t["ordinal"] == question + 1 and t["speaker"] == "candidate" for t in turns):
            return s, "replay"
        raise Problem(409, "stale_question", "That question has moved on. Reload to see the current one.")
    text = " ".join(text.split())[:MAX_ANSWER_CHARS]
    if not text:
        raise Problem(422, "empty_answer", "Write an answer first, or say you'd like to skip the question.")
    mine = await repo.add_turn(tx, s, ordinal=last["ordinal"] + 1, speaker="candidate", kind="answer", text=text,
                               theme_id=last["theme_id"])
    plan = await repo.plan(tx, s["stage_run_id"])
    assert plan is not None
    s, _, done = await _interviewer_turn(tx, bus, services, settings, s, plan, [*turns, mine])
    if done:
        s = await submit(tx, bus, s, by="candidate", reason="completed")
        return s, "done"
    return s, "next"


async def end_early(tx: Tx, bus: EventBus, s: dict[str, Any], grace: int) -> dict[str, Any]:
    s = await settle(tx, bus, s, grace)
    if s["status"] == "in_progress":
        s = await submit(tx, bus, s, by="candidate", reason="ended_early")
    return s


async def submit(tx: Tx, bus: EventBus, s: dict[str, Any], *, by: str, reason: str) -> dict[str, Any]:
    """in_progress → submitted, once. Scoring starts from the stage.submitted event."""
    if s["status"] != "in_progress":
        return s
    s = await repo.update_session(tx, s["id"], {"status": "submitted", "submitted_at": now(), "submitted_by": by,
                                                "ended_reason": reason})
    await bus.publish(tx, bus.event("stage.submitted", subject=s["stage_run_id"], workspace_id=s["workspace_id"],
                                    data=_event_data(s) | {"by": by}))
    return s


async def submit_expired(db: Database, bus: EventBus, grace: int) -> dict[str, int]:
    """Cron, every minute: submit every interview whose time ran out, with the transcript so far."""
    submitted = 0
    async with db.transaction() as tx:
        rows = await repo.expired_sessions(tx, grace)
    for row in rows:
        try:
            async with db.transaction() as tx:
                s = await repo.session(tx, row["id"], for_update=True)
                if s is not None and time_up(s, grace):
                    await submit(tx, bus, s, by="timeout", reason="time_up")
                    submitted += 1
        except Exception:
            log.exception("could not submit the expired interview %s", row["id"])
    return {"submitted": submitted}


async def close(tx: Tx, application_id: uuid.UUID) -> None:
    """The candidate withdrew: an interview not yet submitted closes."""
    s = await repo.session_for_application(tx, application_id, for_update=True)
    if s is not None and s["status"] in ("invited", "in_progress"):
        await repo.update_session(tx, s["id"], {"status": "closed"})


# ---- the voice agent ------------------------------------------------------------------------------


def welcome_back(turns: list[dict[str, Any]]) -> str:
    last = next((t for t in reversed(turns) if t["speaker"] == "interviewer"), None)
    if last is None:
        return ""
    if last["kind"] == "opening":
        return last["text"]
    return f"Welcome back. Let's pick up where we left off. {last['text']}"


async def agent_begin(tx: Tx, bus: EventBus, settings: Settings, s: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """The agent joined the room: what it says first. The opening the first time; after a rejoin, the last
    question again."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if s["status"] != "in_progress" or s["mode"] != "voice":
        return s, ""
    turns = await repo.turns(tx, s["id"])
    begins = int((s["state"] or {}).get("voice_begins", 0))
    s = await repo.update_session(tx, s["id"], {"state": {**(s["state"] or {}), "voice_begins": begins + 1}})
    if begins == 0 and len(turns) == 1:
        return s, turns[0]["text"]
    return s, welcome_back(turns)


async def agent_event(tx: Tx, bus: EventBus, settings: Settings, s: dict[str, Any], kind: str) -> dict[str, Any]:
    s = await settle(tx, bus, s, settings.grace_seconds)
    if kind == "candidate_left" and s["status"] == "in_progress":
        s = await repo.update_session(tx, s["id"], {"disconnects": s["disconnects"] + 1})
    return s


# ---- scoring --------------------------------------------------------------------------------------


# Checks that stop a score from counting without a person looking at it: fewer than two scorings, scorings that
# disagree by two levels on a theme, or a scoring that skipped a theme.
REVIEW_FLAGS = ("single_scoring", "low_agreement", "incomplete_scoring")


async def score(tx: Tx, bus: EventBus, gate: BudgetGate | None, session_id: uuid.UUID) -> None:
    """Score a submitted interview and publish stage.scored. When the day's AI budget is spent the session waits
    and the score-waiting cron scores it later. No answers, or a model that fails, sends it to a person."""
    s = await repo.session(tx, session_id, for_update=True)
    if s is None or s["status"] != "submitted":
        return
    turns = await repo.turns(tx, s["id"])
    if not any(t["speaker"] == "candidate" and t["text"].strip() for t in turns):
        s = await repo.update_session(tx, s["id"], {"status": "needs_review", "reason": "no_answers"})
        await _scored(tx, bus, s, status="needs_review", reason="no_answers")
        return
    if gate is not None and not (status := await gate.check(s["workspace_id"])).allowed:
        log.info("scoring %s waits for the %s budget", session_id, status.scope)
        await repo.update_session(tx, s["id"], {"reason": "waiting_budget"})
        return
    plan = await repo.plan(tx, s["stage_run_id"])
    assert plan is not None
    with metering() as meter:
        try:
            out = await interview_score.score(plan["title"], list(plan["themes"]),
                                              [{"speaker": t["speaker"], "text": t["text"]} for t in turns])
        except Exception:
            out = None
            log.exception("interview scoring failed for %s", session_id)
    if meter.calls:
        await _usage(tx, bus, s, meter.items())
    if out is None or not out.get("runs"):
        s = await repo.update_session(tx, s["id"], {"status": "needs_review", "reason": "model_failed"})
        await _scored(tx, bus, s, status="needs_review", reason="model_failed")
        return
    answer_ordinals = [t["ordinal"] for t in turns if t["speaker"] == "candidate" and t["text"].strip()]
    # The score is kept for the reviewer, but these checks send it to a person before it counts.
    review = next((f for f in REVIEW_FLAGS if f in out["flags"]), None)
    outcome = "needs_review" if review else "scored"
    s = await repo.update_session(tx, s["id"], {
        "status": outcome, "score": out["score"], "flags": out["flags"], "reason": review,
        "result": {"themes": out["results"], "injection_flags": out["injection_flags"],
                   "answers": [{"number": i, "ordinal": o} for i, o in enumerate(answer_ordinals, start=1)],
                   "scorings": len(out["runs"]), "model_calls": out["model_calls"]},
        "model_id": interview_score.model_label(), "prompt_version": interview_score.prompt_label(),
        "scored_at": now()})
    await _scored(tx, bus, s, status=outcome, score=out["score"], reason=review)


async def score_waiting(db: Database, bus: EventBus, gate: BudgetGate) -> dict[str, int]:
    """Cron: score interviews submitted more than five minutes ago and still unscored."""
    scored = waiting = 0
    async with db.transaction() as tx:
        rows = await repo.unscored_sessions(tx, older_than_seconds=300)
    for row in rows:
        try:
            async with db.transaction() as tx:
                await score(tx, bus, gate, row["id"])
                after = await repo.session(tx, row["id"])
                if after and after["status"] == "submitted":
                    waiting += 1
                else:
                    scored += 1
        except Exception:
            log.exception("could not score the waiting interview %s", row["id"])
            waiting += 1
    return {"scored": scored, "waiting": waiting}


async def _scored(tx: Tx, bus: EventBus, s: dict[str, Any], *, status: str, score: float | None = None,
                  reason: str | None = None) -> None:
    await bus.publish(tx, bus.event("stage.scored", subject=s["application_id"], workspace_id=s["workspace_id"],
                                    data=_event_data(s) | {"status": status, "score": score, "reason": reason}))
