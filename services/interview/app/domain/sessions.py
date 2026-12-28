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
from app.domain import conduct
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


def is_settled(s: dict[str, Any], grace: int) -> bool:
    """Whether `settle` would leave the session as it is, so showing it needs no lock."""
    return not time_up(s, grace) and not (s["status"] == "invited" and window_closed(s))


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


async def _next(tx: Tx, bus: EventBus, services: Services, settings: Settings, s: dict[str, Any],
                plan: dict[str, Any], turns: list[dict[str, Any]], *, opening: bool = False) -> dict[str, Any]:
    """Run the interviewer on the transcript so far. Stores nothing but its usage."""

    async def retrieve(queries: list[str], used: list[int]) -> list[dict[str, Any]]:
        return await services.resume_search(s["application_id"], queries, k=2, exclude=used)

    with metering() as meter:
        out = await interviewer.next_turn({
            "title": plan["title"], "themes": list(plan["themes"]), "context": plan["context"],
            "turns": [{"speaker": t["speaker"], "kind": t["kind"], "text": t["text"], "theme_id": t["theme_id"]}
                      for t in turns],
            "progress": dict(s["state"] or {}), "elapsed_s": elapsed(s), "duration_s": s["duration_minutes"] * 60,
            "wrap_up_s": settings.wrap_up_seconds, "opening": opening, "duration_minutes": s["duration_minutes"]},
            retrieve)
    if meter.calls:
        await _usage(tx, bus, s, meter.items())
    return dict(out)


async def _ask(tx: Tx, s: dict[str, Any], out: dict[str, Any], *, ordinal: int, **state: Any) -> dict[str, Any]:
    """Store the interviewer's turn and its progress."""
    await repo.add_turn(tx, s, ordinal=ordinal, speaker="interviewer", kind=out["kind"], text=out["text"],
                        theme_id=out.get("theme_id"), excerpts=out.get("excerpt_ids"),
                        fallback=bool(out.get("fallback")))
    progress = interviewer.advance(s["state"] or {}, {**out, "kind": out.get("asked_as", out["kind"])},  # type: ignore[typeddict-item]
                                   elapsed(s))
    return await repo.update_session(tx, s["id"], {"state": {**(s["state"] or {}), **progress, **state}})


async def start(tx: Tx, bus: EventBus, services: Services, gate: BudgetGate | None, settings: Settings,
                s: dict[str, Any], *, mode: str, device_check: dict[str, Any] | None = None) -> dict[str, Any]:
    """Start the interview, or rejoin the running one (a reload, a dropped connection, or a switch between voice
    and typing). The clock starts on the first start and never pauses."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if mode == "voice" and not settings.voice_enabled:
        raise Problem(409, "voice_unavailable", "Voice interviews are currently unavailable. You can type instead.")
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
        raise Problem(409, "not_ready", "Your interview is still being prepared. Please try again in a minute.")
    if gate is not None and not (status := await gate.check(s["workspace_id"])).allowed:
        raise BudgetExceeded(status)
    started = now()
    s = await repo.update_session(tx, s["id"], {
        "status": "in_progress", "mode": mode, "started_at": started,
        "ends_at": started + timedelta(minutes=s["duration_minutes"]), "room_name": room_name(s["id"]),
        "device_check": device_check})
    await bus.publish(tx, bus.event("stage.started", subject=s["stage_run_id"], workspace_id=s["workspace_id"],
                                    data=_event_data(s) | {"deadline_at": s["ends_at"], "mode": mode}))
    out = await _next(tx, bus, services, settings, s, plan, [], opening=True)
    return await _ask(tx, s, out, ordinal=1)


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
    if question is not None:
        waiting = {t["ordinal"] for t in turns if t["ordinal"] > max(
            (c["ordinal"] for c in turns if c["speaker"] == "candidate"), default=0)}
        if question not in waiting:  # a warning may have come after the question, so any of these will do
            if any(t["ordinal"] == question and t["speaker"] == "interviewer" for t in turns):
                return s, "replay"
            raise Problem(409, "stale_question", "The interview has moved on. Reload to see the current question.")
    text = " ".join(text.split())[:MAX_ANSWER_CHARS]
    if not text:
        raise Problem(422, "empty_answer", "Write an answer first, or say you would like to skip the question.")
    theme_id = next((t["theme_id"] for t in reversed(turns) if t["theme_id"]), None)
    mine = {"speaker": "candidate", "kind": "answer", "text": text, "theme_id": theme_id}
    plan = await repo.plan(tx, s["stage_run_id"])
    assert plan is not None
    out = await _next(tx, bus, services, settings, s, plan, [*turns, mine])
    intent = out.get("intent", "answer")
    ordinal = last["ordinal"] + 1
    await repo.add_turn(tx, s, ordinal=ordinal, speaker="candidate", kind="answer" if intent == "answer" else "aside",
                        text=text, theme_id=theme_id)

    streaks, warn = _judge(s["state"] or {}, text, intent)
    if warn and not out.get("done"):
        category, detail = warn
        s, warning, ended = await _warn(tx, s, category, detail)
        if ended:
            await repo.add_turn(tx, s, ordinal=ordinal + 1, speaker="interviewer", kind="closing",
                                text=warning["message"])
            return await submit(tx, bus, s, by="interviewer", reason=category), "done"
        # The warning comes instead of the reply, then the question to carry on with.
        out = {**out, "text": f"{warning['message']} {out['question']}", "asked_as": out["kind"], "kind": "warning"}
    s = await _ask(tx, s, out, ordinal=ordinal + 1, **streaks)
    if out.get("done"):
        return await submit(tx, bus, s, by="candidate", reason="completed"), "done"
    return s, "next"


def _judge(state: dict[str, Any], text: str, intent: str) -> tuple[dict[str, int], tuple[conduct.Category, str] | None]:
    """Whether the candidate's turn earns a warning, and the running counts of off-topic and small-talk turns."""
    off = int(state.get("off_topic_streak", 0)) + 1 if intent == "off_topic" else 0
    chat = int(state.get("small_talk_streak", 0)) + 1 if intent == "conversation" else 0
    warn: tuple[conduct.Category, str] | None = None
    if intent == "inappropriate" or conduct.profane(text):
        warn = ("conduct", "Abusive or explicit language")
    elif off and (off >= conduct.OFF_TOPIC_STREAK or len(text.split()) >= conduct.OFF_TOPIC_WORDS):
        warn = ("off_topic", "Talked about something else instead of answering")
        off = 0
    elif chat >= conduct.SMALL_TALK_STREAK:
        warn = ("off_topic", "Small talk instead of answering")
        chat = 0
    return {"off_topic_streak": off, "small_talk_streak": chat}, warn


async def _warn(tx: Tx, s: dict[str, Any], category: conduct.Category, detail: str
                ) -> tuple[dict[str, Any], dict[str, Any], bool]:
    """Add a warning to the session. Returns it, and whether it was the last one allowed."""
    warnings = conduct.add(list(s["warnings"] or []), category, detail, now())
    s = await repo.update_session(tx, s["id"], {"warnings": warnings, "flags": conduct.flags(warnings)})
    return s, warnings[-1], warnings[-1]["number"] >= conduct.WARNING_LIMIT


async def _notice(tx: Tx, s: dict[str, Any], text: str, *, kind: str = "notice") -> dict[str, Any]:
    """Something the interviewer says without being answered: kept in the transcript, and waiting in
    `state.unspoken` for the voice agent to say."""
    turns = await repo.turns(tx, s["id"])
    await repo.add_turn(tx, s, ordinal=(turns[-1]["ordinal"] + 1) if turns else 1, speaker="interviewer", kind=kind,
                        text=text)
    state = dict(s["state"] or {})
    state["unspoken"] = f"{state.get('unspoken', '')} {text}".strip()
    return await repo.update_session(tx, s["id"], {"state": state})


async def take_unspoken(tx: Tx, s: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """What the voice agent still has to say, once."""
    state = dict(s["state"] or {})
    text = str(state.pop("unspoken", ""))
    if text:
        s = await repo.update_session(tx, s["id"], {"state": state})
    return s, text


async def integrity(tx: Tx, bus: EventBus, settings: Settings, s: dict[str, Any], kind: str) -> dict[str, Any]:
    """The candidate left the interview's tab, window or full screen: a warning, and the end at the third. The
    events one switch fires together count once."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if s["status"] != "in_progress":
        return s
    last = next((w for w in reversed(s["warnings"] or []) if w["category"] == "integrity"), None)
    if last and (now() - datetime.fromisoformat(last["at"])).total_seconds() < conduct.INTEGRITY_GAP_S:
        return s
    s, warning, ended = await _warn(tx, s, "integrity", conduct.INTEGRITY_DETAIL[kind])
    s = await _notice(tx, s, warning["message"], kind="closing" if ended else "notice")
    if ended:
        s = await submit(tx, bus, s, by="interviewer", reason="integrity")
    return s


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
                                    # Other services only tell a time-out from a hand-in.
                                    data=_event_data(s) | {"by": "timeout" if by == "timeout" else "candidate"}))
    return s


async def submit_expired(db: Database, bus: EventBus, grace: int) -> dict[str, int]:
    """Cron, every 30 minutes: submit every interview whose time ran out, with the transcript so far."""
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


def welcome_back(s: dict[str, Any], turns: list[dict[str, Any]]) -> str:
    """What the interviewer says when the candidate comes back: the opening if nothing was said yet, otherwise the
    question that's waiting."""
    asked = [t for t in turns if t["speaker"] == "interviewer" and t["kind"] != "notice"]
    if not asked:
        return ""
    if asked[-1]["kind"] == "opening":
        return asked[-1]["text"]
    question = (s["state"] or {}).get("question") or asked[-1]["text"]
    return f"Welcome back. Let's pick up where we left off. {question}"


async def agent_begin(tx: Tx, bus: EventBus, settings: Settings, s: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """The agent joined the room: what it says first. The opening the first time; after a rejoin, the last
    question again."""
    s = await settle(tx, bus, s, settings.grace_seconds)
    if s["status"] != "in_progress" or s["mode"] != "voice":
        return s, ""
    s, _ = await take_unspoken(tx, s)  # said to an earlier connection, or shown on screen since
    turns = await repo.turns(tx, s["id"])
    begins = int((s["state"] or {}).get("voice_begins", 0))
    s = await repo.update_session(tx, s["id"], {"state": {**(s["state"] or {}), "voice_begins": begins + 1}})
    if begins == 0 and len(turns) == 1:
        return s, turns[0]["text"]
    return s, welcome_back(s, turns)


async def agent_event(tx: Tx, bus: EventBus, settings: Settings, s: dict[str, Any], kind: str
                      ) -> tuple[dict[str, Any], str, bool]:
    """Something happened in the room. Returns the session, what the agent says, and whether it then leaves.

    `notices` asks for anything waiting to be said (the page tells the agent when it reported leaving the window).
    `silent` and `inactive` come from the agent's own clock: 30 seconds without the candidate speaking, then 30
    more after the interviewer said so."""
    was = s["status"]
    s = await settle(tx, bus, s, settings.grace_seconds)
    if kind == "notices":
        s, say = await take_unspoken(tx, s)
        return s, say, bool(say) and s["status"] != "in_progress"
    if s["status"] != "in_progress" or was != "in_progress":
        return s, "", False
    if kind == "candidate_left":
        s = await repo.update_session(tx, s["id"], {"disconnects": s["disconnects"] + 1})
    elif s["mode"] != "voice":
        pass
    elif kind == "candidate_joined":
        return s, welcome_back(s, await repo.turns(tx, s["id"])), False
    elif kind == "silent":
        s = await _notice(tx, s, conduct.SILENCE)
        s, say = await take_unspoken(tx, s)
        return s, say, False
    elif kind == "inactive":
        s = await _notice(tx, s, conduct.INACTIVE, kind="closing")
        s, say = await take_unspoken(tx, s)
        return await submit(tx, bus, s, by="interviewer", reason="inactivity"), say, True
    return s, "", False


# ---- scoring --------------------------------------------------------------------------------------


# Checks that stop a score from counting without a person looking at it: fewer than two scorings, scorings that
# disagree by two levels on a theme, or a scoring that skipped a theme.
REVIEW_FLAGS = ("single_scoring", "low_agreement", "incomplete_scoring")


def scored_turns(turns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The turns that count: questions and answers, without small talk, notices or what wasn't an answer."""
    return [t for t in turns if t["kind"] not in ("aside", "reply", "notice")]


async def score(tx: Tx, bus: EventBus, gate: BudgetGate | None, session_id: uuid.UUID) -> None:
    """Score a submitted interview and publish stage.scored. When the day's AI budget is spent the session waits
    and the score-waiting cron scores it later. No answers, or a model that fails, sends it to a person."""
    s = await repo.session(tx, session_id, for_update=True)
    if s is None or s["status"] != "submitted":
        return
    turns = scored_turns(await repo.turns(tx, s["id"]))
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
        "status": outcome, "score": out["score"],
        "flags": [*out["flags"], *conduct.flags(s["warnings"] or [])], "reason": review,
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
