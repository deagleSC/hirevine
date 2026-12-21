"""The numbers on the analytics pages, computed from the read models' rows. Pure functions, so they are tested
against hand-computed examples (tests/test_metrics.py) with no database.

Definitions, as the product spec asks for them:

- **Reached** a node: invited to it (the first node is reached by applying).
- **Completed** a node: handed it in or it was scored (needs_review counts: the candidate did their part).
- **Completion rate**: completed / reached. **Drop-off** is its complement.
- **Pass rate** (the fairness view): advanced / decided, for decisions made by the team or by auto-advance.
- **Time in node**: invited to decided, in hours; **time to complete**: invited to handed in (or scored).
- **AI agreement**: of the team's own decisions on runs the AI had a recommendation for, the share where the team
  did what the AI recommended (advance at or above the pass mark, stop below). Auto-advances are left out, since
  they follow the AI by definition.
"""

from __future__ import annotations

import statistics
from collections import Counter
from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
NODE_ORDER = ("resume_analysis", "take_home", "online_assessment", "ai_interview")
LABELS = {"resume_analysis": "Resume analysis", "take_home": "Take-home", "online_assessment": "Online assessment",
          "ai_interview": "AI interview"}
DEFAULT_THRESHOLD = 60  # the application service's default pass mark
BIN = 10  # score histogram bins: 0-9, 10-19, ..., 90-100
MIN_DECISIONS_FOR_FLAG = 5


def in_sentence(label: str) -> str:
    """A stage label inside a sentence: "Take-home" becomes "take-home", but "AI interview" keeps its acronym."""
    return label if label[:2].isupper() else label[:1].lower() + label[1:]


def _hours(a: datetime | None, b: datetime | None) -> float | None:
    if a is None or b is None or b < a:
        return None
    return (b - a).total_seconds() / 3600


def median(values: Iterable[float | None]) -> float | None:
    vs = [v for v in values if v is not None]
    return round(statistics.median(vs), 1) if vs else None


def rate(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole else None


def histogram(scores: Iterable[float | None]) -> list[dict[str, int]]:
    """Counts per 10-point bin from 0 to 100 (100 falls in the last bin). Always ten bins, so charts line up."""
    counts = Counter(min(int(float(s) // BIN), 9) for s in scores if s is not None)
    return [{"start": i * BIN, "end": i * BIN + BIN - 1 if i < 9 else 100, "count": counts.get(i, 0)}
            for i in range(10)]


def reached(run: dict[str, Any]) -> bool:
    return any(run.get(k) is not None for k in ("invited_at", "started_at", "submitted_at", "score_status",
                                                 "decision"))


def completed(run: dict[str, Any]) -> bool:
    return run.get("submitted_at") is not None or run.get("score_status") is not None


def node_order(pipeline: Sequence[dict[str, Any]] | None, runs: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """The listing's scored nodes in pipeline order with labels and pass marks; without the pipeline, the nodes seen
    in the runs, in the usual order."""
    if pipeline:
        return [{"node_type": n["type"], "label": n.get("label") or LABELS.get(n["type"], n["type"]),
                 "threshold": n.get("threshold") if n.get("threshold") is not None else DEFAULT_THRESHOLD}
                for n in pipeline if n["type"] in NODE_ORDER]
    seen = {r["node_type"] for r in runs}
    return [{"node_type": t, "label": LABELS[t], "threshold": DEFAULT_THRESHOLD} for t in NODE_ORDER if t in seen]


def node_stats(node: dict[str, Any], runs: list[dict[str, Any]]) -> dict[str, Any]:
    mine = [r for r in runs if r["node_type"] == node["node_type"]]
    got_there = [r for r in mine if reached(r)]
    done = [r for r in got_there if completed(r)]
    scored = [float(r["score"]) for r in mine if r.get("score_status") == "scored" and r.get("score") is not None]
    advanced = sum(1 for r in mine if r.get("decision") == "advanced")
    stopped = sum(1 for r in mine if r.get("decision") == "stopped")
    team = [r for r in mine if r.get("decided_by") == "manager" and r.get("recommendation")]
    agreed = sum(1 for r in team if (r["decision"] == "advanced") == (r["recommendation"] == "advance"))
    return {
        **node,
        "reached": len(got_there),
        "completed": len(done),
        "completion_rate": rate(len(done), len(got_there)),
        "drop_off_rate": None if not got_there else round(1 - len(done) / len(got_there), 3),
        "timed_out": sum(1 for r in mine if r.get("submitted_by") == "timeout"),
        "needs_review": sum(1 for r in mine if r.get("score_status") == "needs_review"),
        "scored": len(scored),
        "median_score": median(scored),
        "at_or_above_threshold": sum(1 for s in scored if s >= node["threshold"]),
        "histogram": histogram(scored),
        "advanced": advanced,
        "stopped": stopped,
        "pass_rate": rate(advanced, advanced + stopped),
        "median_hours_to_complete": median(_hours(r.get("invited_at"), r.get("submitted_at") or r.get("scored_at"))
                                           for r in done),
        "median_hours_in_node": median(_hours(r.get("invited_at"), r.get("decided_at")) for r in mine),
        "team_decisions": len(team),
        "agreed": agreed,
        "agreement_rate": rate(agreed, len(team)),
        "uneven": False,
    }


def flag_uneven(nodes: list[dict[str, Any]]) -> None:
    """Mark a node whose pass rate is under half the pass rate of every other node's decisions combined, once it
    has enough decisions to mean something. A prompt to review the node's settings, not a verdict."""
    for n in nodes:
        decided = n["advanced"] + n["stopped"]
        others = [o for o in nodes if o is not n]
        o_adv, o_dec = sum(o["advanced"] for o in others), sum(o["advanced"] + o["stopped"] for o in others)
        if decided >= MIN_DECISIONS_FOR_FLAG and o_dec >= MIN_DECISIONS_FOR_FLAG and n["pass_rate"] is not None:
            n["uneven"] = n["pass_rate"] < 0.5 * (o_adv / o_dec)


def per_day(times: Iterable[datetime], start: date, end: date) -> list[dict[str, Any]]:
    """Applications per IST day from start to end, inclusive, with zero days filled in."""
    counts = Counter(t.astimezone(IST).date() for t in times)
    days = (end - start).days
    return [{"day": (start + timedelta(days=i)).isoformat(), "count": counts.get(start + timedelta(days=i), 0)}
            for i in range(max(days, 0) + 1)]


def today_ist(now: datetime | None = None) -> date:
    return (now or datetime.now(UTC)).astimezone(IST).date()


def outcome_stats(decisions: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Frozen outcomes (the outcome service's decisions and absolute scores), or None before the listing closed."""
    if not decisions:
        return None
    active = [d for d in decisions if d.get("decision")]
    absolute = [float(d["absolute"]) for d in decisions if d.get("absolute") is not None]
    return {
        "candidates": len(decisions),
        "shortlisted": sum(1 for d in active if d["decision"] == "shortlist"),
        "not_selected": sum(1 for d in active if d["decision"] == "not_selected"),
        "released": any(d.get("released") for d in decisions),
        "median_absolute": median(absolute),
        "histogram": histogram(absolute),
    }


def funnel(applicants: int, nodes: list[dict[str, Any]], outcome: dict[str, Any] | None) -> list[dict[str, Any]]:
    steps = [{"key": "applied", "label": "Applied", "count": applicants}]
    for i, n in enumerate(nodes):
        if i > 0:
            steps.append({"key": f"{n['node_type']}:reached", "label": f"Reached {in_sentence(n['label'])}",
                          "count": n["reached"]})
        steps.append({"key": f"{n['node_type']}:completed", "label": f"Completed {in_sentence(n['label'])}",
                      "count": n["completed"]})
    if outcome is not None:
        steps.append({"key": "shortlisted", "label": "Shortlisted", "count": outcome["shortlisted"]})
    return steps


def listing_report(apps: list[dict[str, Any]], runs: list[dict[str, Any]],
                   pipeline: Sequence[dict[str, Any]] | None, decisions: list[dict[str, Any]],
                   now: datetime | None = None, start: date | None = None,
                   end: date | None = None) -> dict[str, Any]:
    nodes = [node_stats(n, runs) for n in node_order(pipeline, runs)]
    flag_uneven(nodes)
    outcome = outcome_stats(decisions)
    team = sum(n["team_decisions"] for n in nodes)
    agreed = sum(n["agreed"] for n in nodes)
    # From publishing (or the first application) to closing (or today), at most 90 days.
    last = min(end or today_ist(now), today_ist(now))
    first = min((a["applied_at"].astimezone(IST).date() for a in apps), default=last)
    begin = min(start or first, first)
    last = min(last, begin + timedelta(days=89))
    return {
        "applicants": len(apps),
        "withdrawn": sum(1 for a in apps if a.get("withdrawn_at")),
        "released": sum(1 for a in apps if a.get("released_at")),
        "nodes": nodes,
        "funnel": funnel(len(apps), nodes, outcome),
        "outcome": outcome,
        "agreement": {"team_decisions": team, "agreed": agreed, "rate": rate(agreed, team)},
        "applications_per_day": per_day((a["applied_at"] for a in apps), min(begin, last), last),
    }
