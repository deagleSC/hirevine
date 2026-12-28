"""Organisation reports: what each kind holds, computed from the read models' rows for a period of days (IST). Pure
functions, tested against hand-computed examples in tests/test_reports.py.

A report is figures, optional charts and tables in one shape, so the app draws, prints and exports every kind the same
way. Two ways of counting, and each report says which it uses:

- **By event**: what happened in the period (applications received, decisions made). Compared with the same number of
  days just before it.
- **By applicant**: the people who applied in the period, and where they are at the moment of generating. Not
  compared, because earlier applicants have had longer to move on.
"""

from __future__ import annotations

import statistics
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from app.domain import metrics
from app.domain.metrics import IST, LABELS, NODE_ORDER, hours_between, median, rate

ReportKind = Literal["hiring_summary", "pipeline", "assessment_quality", "ai_decisions", "usage"]
Unit = Literal["text", "listing", "date", "count", "percent", "hours", "days", "minutes", "score"]
Row = dict[str, Any]

EVERY_NODE = [{"node_type": t, "label": LABELS[t], "threshold": metrics.DEFAULT_THRESHOLD} for t in NODE_ORDER]


@dataclass(frozen=True)
class Period:
    start: date
    end: date

    def has(self, at: datetime | None) -> bool:
        return at is not None and self.start <= at.astimezone(IST).date() <= self.end

    def before(self) -> Period:
        """The same number of days, ending the day before this period starts."""
        days = (self.end - self.start).days + 1
        return Period(self.start - timedelta(days=days), self.start - timedelta(days=1))


@dataclass
class Facts:
    listings: list[Row]
    apps: list[Row]
    runs: list[Row]
    #: The outcome service's frozen decisions. Only the hiring summary reads them.
    decisions: list[Row] = field(default_factory=list)
    #: The plan service's answer, or None when it couldn't be reached. Only the usage report reads it.
    plan: Row | None = None
    now: datetime = field(default_factory=lambda: datetime.now(UTC))


def _figure(key: str, label: str, value: float | None, unit: Unit = "count", previous: float | None = None,
            hint: str | None = None) -> Row:
    return {"key": key, "label": label, "value": value, "unit": unit, "previous": previous, "hint": hint}


def _table(key: str, title: str, description: str, columns: list[tuple[str, str, Unit]], rows: list[list[Any]]) -> Row:
    return {"key": key, "title": title, "description": description,
            "columns": [{"key": k, "label": label, "unit": unit} for k, label, unit in columns], "rows": rows}


def _report(figures: list[Row], tables: list[Row], notes: list[str], *, funnel: list[Row] | None = None,
            applications_per_day: list[Row] | None = None, scores: list[Row] | None = None) -> Row:
    return {"figures": figures, "funnel": funnel or [], "applications_per_day": applications_per_day or [],
            "scores": scores or [], "tables": tables, "notes": notes}


def _by_listing(rows: Iterable[Row]) -> dict[uuid.UUID, list[Row]]:
    out: dict[uuid.UUID, list[Row]] = {}
    for r in rows:
        out.setdefault(r["listing_id"], []).append(r)
    return out


def _quartiles(values: list[float]) -> tuple[float | None, float | None]:
    """The middle half of the scores: a quarter are below the first figure and a quarter above the second."""
    if len(values) < 2:
        return (round(values[0], 1), round(values[0], 1)) if values else (None, None)
    q1, _, q3 = statistics.quantiles(values, n=4, method="inclusive")
    return round(q1, 1), round(q3, 1)


def _scored(run: Row) -> bool:
    return run.get("score_status") == "scored" and run.get("score") is not None


def _overruled(run: Row) -> bool:
    return (run.get("decided_by") == "manager" and run.get("recommendation") is not None
            and (run["decision"] == "advanced") != (run["recommendation"] == "advance"))


def _agreement(runs: Iterable[Row]) -> tuple[int, int]:
    """The team's own decisions that had an AI recommendation, and how many followed it."""
    team = [r for r in runs if r.get("decision") and r.get("decided_by") == "manager" and r.get("recommendation")]
    return len(team), sum(1 for r in team if not _overruled(r))


def _status(listing: Row) -> str:
    if listing.get("released_at"):
        return "Outcomes released"
    if listing.get("closed_at"):
        return "Closed"
    return "Hidden" if listing.get("hidden") else "Live"


def _open_in(listing: Row, period: Period) -> bool:
    """On the job board for at least part of the period."""
    if not listing.get("published_at") or listing["published_at"].astimezone(IST).date() > period.end:
        return False
    closed = listing.get("closed_at")
    return closed is None or closed.astimezone(IST).date() >= period.start


def missing_outcomes(facts: Facts, period: Period) -> bool:
    """Outcomes were released in either period but the outcome service gave none, so a shortlist would read 0."""
    released = any(period.has(a.get("released_at")) or period.before().has(a.get("released_at")) for a in facts.apps)
    return released and not facts.decisions


# ---- the reports ----------------------------------------------------------------------------------------------------


def hiring_summary(facts: Facts, period: Period) -> Row:
    applied = {a["application_id"]: a["applied_at"] for a in facts.apps}
    shortlisted = {uuid.UUID(str(d["application_id"])) for d in facts.decisions
                   if d.get("released") and d.get("decision") == "shortlist"}

    def count(p: Period) -> dict[str, float | None]:
        released = [a for a in facts.apps if p.has(a.get("released_at"))]
        first = [r for r in facts.runs if r["node_type"] == "resume_analysis" and p.has(r.get("decided_at"))]
        return {
            "applications": sum(1 for a in facts.apps if p.has(a["applied_at"])),
            "decisions": sum(1 for r in facts.runs if p.has(r.get("decided_at"))),
            "outcomes": len(released),
            "shortlisted": sum(1 for a in released if a["application_id"] in shortlisted),
            "first_decision": median(hours_between(applied.get(r["application_id"]), r["decided_at"]) for r in first),
            "to_outcome": median((a["released_at"] - a["applied_at"]).total_seconds() / 86400 for a in released),
        }

    now, then = count(period), count(period.before())
    cohort = {a["application_id"] for a in facts.apps if period.has(a["applied_at"])}
    runs = [r for r in facts.runs if r["application_id"] in cohort]
    stats = [metrics.node_stats(n, runs) for n in metrics.node_order(None, runs)]
    outcome = metrics.outcome_stats([d for d in facts.decisions
                                     if d.get("released") and uuid.UUID(str(d["application_id"])) in cohort])
    apps, all_runs = _by_listing(facts.apps), _by_listing(facts.runs)
    rows = []
    for listing in facts.listings:
        lid = listing["listing_id"]
        mine = apps.get(lid, [])
        new = sum(1 for a in mine if period.has(a["applied_at"]))
        decided = sum(1 for r in all_runs.get(lid, []) if period.has(r.get("decided_at")))
        out = [a for a in mine if period.has(a.get("released_at"))]
        if new or decided or out or _open_in(listing, period):
            rows.append([str(lid), _status(listing), _day(listing.get("published_at")), new, decided, len(out),
                         sum(1 for a in out if a["application_id"] in shortlisted)])
    rows.sort(key=lambda r: -r[3])
    return _report(
        [_figure("applications", "Applications received", now["applications"], previous=then["applications"]),
         _figure("decisions", "Stage decisions made", now["decisions"], previous=then["decisions"]),
         _figure("outcomes", "Candidates given an outcome", now["outcomes"], previous=then["outcomes"]),
         _figure("shortlisted", "Candidates shortlisted", now["shortlisted"], previous=then["shortlisted"]),
         _figure("first_decision", "Median time to first decision", now["first_decision"], "hours",
                 then["first_decision"], "From applying to the resume decision"),
         _figure("to_outcome", "Median time to outcome", now["to_outcome"], "days", then["to_outcome"],
                 "From applying to the released outcome")],
        [_table("listings", "Activity by listing", "Listings that were open or active in the period.",
                [("listing", "Listing", "listing"), ("status", "Status", "text"),
                 ("published", "Published", "date"), ("applications", "Applications", "count"),
                 ("decisions", "Decisions", "count"), ("outcomes", "Outcomes", "count"),
                 ("shortlisted", "Shortlisted", "count")], rows)],
        ["The funnel follows the people who applied in the period, and shows how far they had got when this report was "
         "generated.",
         "Hirevine records shortlists, not signed offers, so this report counts shortlisted candidates and not hires."],
        funnel=metrics.funnel(len(cohort), stats, outcome) if cohort else None,
        applications_per_day=metrics.per_day((a["applied_at"] for a in facts.apps), period.start, period.end))


def pipeline(facts: Facts, period: Period) -> Row:
    apps = {a["application_id"]: a for a in facts.apps if period.has(a["applied_at"])}
    runs = [r for r in facts.runs if r["application_id"] in apps]
    closed = {x["listing_id"] for x in facts.listings if x.get("closed_at")}

    def waiting(run: Row) -> bool:
        app = apps[run["application_id"]]
        return bool(run.get("score_status") and not run.get("decision") and not app.get("withdrawn_at")
                    and not app.get("released_at") and run["listing_id"] not in closed)

    def team_wait(some: Iterable[Row]) -> float | None:
        return median(hours_between(r.get("scored_at"), r.get("decided_at")) for r in some
                      if r.get("decided_by") == "manager")

    stats = [metrics.node_stats(n, runs) for n in metrics.node_order(None, runs)]
    stages = []
    for s in stats:
        mine = [r for r in runs if r["node_type"] == s["node_type"]]
        stages.append([s["label"], s["reached"], s["completed"], s["completion_rate"], s["timed_out"],
                       sum(1 for r in mine if r.get("extended_at")), s["pass_rate"], s["median_hours_to_complete"],
                       team_wait(mine), sum(1 for r in mine if waiting(r))])
    by_app, by_run = _by_listing(apps.values()), _by_listing(runs)
    listings = []
    for lid, mine in by_app.items():
        theirs = by_run.get(lid, [])
        got_there = [r for r in theirs if metrics.reached(r)]
        listings.append([str(lid), len(mine), sum(1 for a in mine if a.get("withdrawn_at")),
                         rate(sum(1 for r in got_there if metrics.completed(r)), len(got_there)), team_wait(theirs),
                         sum(1 for r in theirs if waiting(r))])
    listings.sort(key=lambda r: (-r[5], -r[1]))
    reached, done = sum(s["reached"] for s in stats), sum(s["completed"] for s in stats)
    held = [hours_between(r.get("scored_at"), facts.now) for r in runs if waiting(r)]
    return _report(
        [_figure("applicants", "Applicants", len(apps)),
         _figure("withdrawn", "Withdrew", sum(1 for a in apps.values() if a.get("withdrawn_at"))),
         _figure("completion", "Stage completion", rate(done, reached), "percent",
                 hint=f"{done} of {reached} stages reached were completed" if reached else None),
         _figure("team_wait", "Median wait for a decision", team_wait(runs), "hours",
                 hint="From the AI's score to your team's decision"),
         _figure("waiting", "Waiting for your team", len(held), hint="Scored, on an open listing, with no decision"),
         _figure("longest_wait", "Longest wait so far", max((h for h in held if h is not None), default=None),
                 "hours")],
        [_table("stages", "Stage by stage", "Where candidates drop off and where time goes.",
                [("stage", "Stage", "text"), ("reached", "Reached", "count"), ("completed", "Completed", "count"),
                 ("completion", "Completion", "percent"), ("timed_out", "Ran out of time", "count"),
                 ("extended", "Given more time", "count"), ("pass_rate", "Pass rate", "percent"),
                 ("to_complete", "Median time to complete", "hours"),
                 ("team_wait", "Median wait for a decision", "hours"), ("waiting", "Waiting now", "count")], stages),
         _table("listings", "By listing", "Listings with the most people waiting come first.",
                [("listing", "Listing", "listing"), ("applicants", "Applicants", "count"),
                 ("withdrawn", "Withdrew", "count"), ("completion", "Stage completion", "percent"),
                 ("team_wait", "Median wait for a decision", "hours"), ("waiting", "Waiting now", "count")],
                listings)],
        ["This report follows the people who applied in the period, and shows where they were when it was generated.",
         "Someone still working on a stage counts as not having completed it yet.",
         "Pass rate is the share of decided candidates who were advanced, by your team or automatically."],
        funnel=metrics.funnel(len(apps), stats, None) if apps else None)


def assessment_quality(facts: Facts, period: Period) -> Row:
    def during(p: Period) -> list[Row]:
        return [r for r in facts.runs if p.has(r.get("scored_at"))]

    def figures(runs: list[Row]) -> dict[str, float | None]:
        team, agreed = _agreement(runs)
        return {"scored": sum(1 for r in runs if _scored(r)),
                "review": sum(1 for r in runs if r.get("score_status") == "needs_review"),
                "review_rate": rate(sum(1 for r in runs if r.get("score_status") == "needs_review"), len(runs)),
                "agreement": rate(agreed, team), "team": team, "agreed": agreed}

    runs = during(period)
    now, then = figures(runs), figures(during(period.before()))
    rows, scores = [], []
    for node in EVERY_NODE:
        mine = [r for r in runs if r["node_type"] == node["node_type"]]
        if not mine:
            continue
        values = [float(r["score"]) for r in mine if _scored(r)]
        low, high = _quartiles(values)
        team, agreed = _agreement(mine)
        rows.append([node["label"], len(values), sum(1 for r in mine if r["score_status"] == "needs_review"),
                     median(values), low, high,
                     median(float(r["score"]) for r in mine if _scored(r) and r.get("decision") == "advanced"),
                     median(float(r["score"]) for r in mine if _scored(r) and r.get("decision") == "stopped"),
                     team, rate(agreed, team)])
        if values:
            scores.append({"label": node["label"], "scored": len(values), "median": median(values),
                           "histogram": metrics.histogram(values)})
    listings = []
    for lid, mine in _by_listing(runs).items():
        team, agreed = _agreement(mine)
        listings.append([str(lid), sum(1 for r in mine if _scored(r)),
                         sum(1 for r in mine if r["score_status"] == "needs_review"), team, rate(agreed, team)])
    listings.sort(key=lambda r: -r[1])
    return _report(
        [_figure("scored", "Stages scored by AI", now["scored"], previous=then["scored"]),
         _figure("review", "Sent to a person to score", now["review"], previous=then["review"],
                 hint="The AI couldn't score these with evidence"),
         _figure("review_rate", "Share sent to a person", now["review_rate"], "percent", then["review_rate"]),
         _figure("agreement", "Agreement with the AI", now["agreement"], "percent", then["agreement"],
                 f"{now['agreed']} of {now['team']} of your team's decisions" if now["team"] else None)],
        [_table("stages", "Scores by stage",
                "A useful stage scores the people you advance well above the people you stop.",
                [("stage", "Stage", "text"), ("scored", "Scored", "count"),
                 ("review", "Sent to a person", "count"), ("median", "Median score", "score"),
                 ("low", "Lower quarter below", "score"), ("high", "Upper quarter above", "score"),
                 ("advanced", "Median, advanced", "score"), ("stopped", "Median, stopped", "score"),
                 ("team", "Team decisions", "count"), ("agreement", "Agreement", "percent")], rows),
         _table("listings", "Scores by listing", "How each listing's scores were used.",
                [("listing", "Listing", "listing"), ("scored", "Scored", "count"),
                 ("review", "Sent to a person", "count"), ("team", "Team decisions", "count"),
                 ("agreement", "Agreement", "percent")], listings)],
        ["Counts every stage scored in the period, with any decision made on it by the time the report was generated.",
         "Agreement leaves out candidates who were advanced automatically, because those follow the AI by definition."],
        scores=scores)


def ai_decisions(facts: Facts, period: Period) -> Row:
    def during(p: Period) -> list[Row]:
        return [r for r in facts.runs if r.get("decision") and p.has(r.get("decided_at"))]

    def share(runs: list[Row]) -> float | None:
        return rate(sum(1 for r in runs if r["decided_by"] == "manager"), len(runs))

    def row(first: str, runs: list[Row]) -> list[Any]:
        n: Callable[[str, str], int] = lambda decision, by: sum(  # noqa: E731
            1 for r in runs if r["decision"] == decision and r["decided_by"] == by)
        over = [r for r in runs if _overruled(r)]
        return [first, n("advanced", "manager"), n("advanced", "auto"), n("stopped", "manager"), n("stopped", "auto"),
                sum(1 for r in over if r["decision"] == "advanced"),
                sum(1 for r in over if r["decision"] == "stopped"),
                sum(1 for r in runs if r["decided_by"] == "manager" and not r.get("recommendation"))]

    runs, earlier = during(period), during(period.before())
    columns: list[tuple[str, str, Unit]] = [
        ("team_advanced", "Advanced by team", "count"), ("auto_advanced", "Advanced automatically", "count"),
        ("team_stopped", "Stopped by team", "count"), ("auto_stopped", "Stopped automatically", "count"),
        ("over_advanced", "Advanced against the AI", "count"), ("over_stopped", "Stopped against the AI", "count"),
        ("no_advice", "Decided without AI advice", "count")]
    stages = [row(n["label"], mine) for n in EVERY_NODE
              if (mine := [r for r in runs if r["node_type"] == n["node_type"]])]
    listings = sorted((row(str(lid), mine) for lid, mine in _by_listing(runs).items()), key=lambda r: -sum(r[1:5]))
    count: Callable[[list[Row], Callable[[Row], bool]], int] = lambda rs, f: sum(1 for r in rs if f(r))  # noqa: E731
    auto_stop: Callable[[Row], bool] = lambda r: r["decision"] == "stopped" and r["decided_by"] == "auto"  # noqa: E731
    return _report(
        [_figure("decisions", "Stage decisions", len(runs), previous=len(earlier)),
         _figure("team", "Made by a person", share(runs), "percent", share(earlier)),
         _figure("auto_stopped", "Stopped without a person", count(runs, auto_stop),
                 previous=count(earlier, auto_stop)),
         _figure("overruled", "AI recommendations overruled", count(runs, _overruled),
                 previous=count(earlier, _overruled))],
        [_table("stages", "Who decided, by stage", "Every decision to advance or stop a candidate.",
                [("stage", "Stage", "text"), *columns], stages),
         _table("listings", "Who decided, by listing", "The same decisions, grouped by listing.",
                [("listing", "Listing", "listing"), *columns], listings)],
        ["The decision log lists every decision behind these totals: the score, the AI's recommendation, the decision, "
         "whether a person or a rule made it, and when. It identifies candidates by application ID, not by name.",
         "Candidates who hadn't started a stage when a listing closed are ended by the closing, not by a decision, so "
         "they aren't counted here.",
         "Hirevine doesn't collect protected characteristics, so this report can't show selection rates or adverse "
         "impact by group. It supports a compliance review and isn't legal advice."])


def usage(facts: Facts, period: Period) -> Row:
    def interview_minutes(runs: Iterable[Row]) -> float:
        hours = (hours_between(r.get("started_at"), r.get("submitted_at")) for r in runs
                 if r["node_type"] == "ai_interview" and r.get("mode") == "voice")
        return round(sum(h for h in hours if h is not None) * 60, 1)

    def count(p: Period) -> dict[str, float]:
        finished = [r for r in facts.runs if r["node_type"] == "ai_interview" and p.has(r.get("submitted_at"))]
        return {"published": sum(1 for x in facts.listings if p.has(x.get("published_at"))),
                "applications": sum(1 for a in facts.apps if p.has(a["applied_at"])),
                "scored": sum(1 for r in facts.runs if _scored(r) and p.has(r.get("scored_at"))),
                "interviews": len(finished), "minutes": interview_minutes(finished)}

    now, then = count(period), count(period.before())
    plan = facts.plan
    caps = {uuid.UUID(str(x["listing_id"])): x for x in plan["listings"]} if plan else {}
    figures = [
        _figure("published", "Listings published", now["published"], previous=then["published"]),
        _figure("applications", "Applications received", now["applications"], previous=then["applications"]),
        _figure("scored", "Stages scored by AI", now["scored"], previous=then["scored"]),
        _figure("interviews", "AI interviews completed", now["interviews"], previous=then["interviews"]),
        _figure("minutes", "Voice interview time", now["minutes"], "minutes", then["minutes"])]
    if plan:
        figures.insert(0, _figure("allowance", "Listing allowance used", plan["listings_used"],
                                  hint=f"Of {plan['listings_quota']} on the {plan['plan_name']} plan, across the whole "
                                       "organisation, when generated"))
    apps, runs = _by_listing(facts.apps), _by_listing(facts.runs)
    rows = []
    for listing in facts.listings:
        lid = listing["listing_id"]
        new = sum(1 for a in apps.get(lid, []) if period.has(a["applied_at"]))
        scored = sum(1 for r in runs.get(lid, []) if _scored(r) and period.has(r.get("scored_at")))
        finished = [r for r in runs.get(lid, []) if r["node_type"] == "ai_interview" and period.has(r["submitted_at"])]
        if not (new or scored or finished or _open_in(listing, period)):
            continue
        cap = caps.get(lid)
        rows.append([str(lid), _status(listing), new, scored, len(finished), interview_minutes(finished),
                     cap["applicants"] if cap else None, cap["cap"] if cap else None])
    rows.sort(key=lambda r: -r[2])
    if not plan:
        rows = [r[:6] for r in rows]
    columns: list[tuple[str, str, Unit]] = [
        ("listing", "Listing", "listing"), ("status", "Status", "text"), ("applications", "Applications", "count"),
        ("scored", "Stages scored", "count"), ("interviews", "Interviews", "count"),
        ("minutes", "Voice time", "minutes")]
    if plan:
        columns += [("total", "Applicants in all", "count"), ("cap", "Applicant limit", "count")]
    return _report(
        figures,
        [_table("listings", "Usage by listing", "Listings that were open or active in the period.", columns, rows)],
        ["Voice time runs from the start of a voice interview to its end. Typed interviews don't use any."]
        + ([] if plan else ["Plan limits weren't available when this report was generated. The Plan page has them."]),
        applications_per_day=metrics.per_day((a["applied_at"] for a in facts.apps), period.start, period.end))


def _day(at: datetime | None) -> str | None:
    return at.astimezone(IST).date().isoformat() if at else None


BUILD: dict[str, Callable[[Facts, Period], Row]] = {
    "hiring_summary": hiring_summary, "pipeline": pipeline, "assessment_quality": assessment_quality,
    "ai_decisions": ai_decisions, "usage": usage,
}
