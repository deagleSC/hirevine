"""oa_grade: one candidate's submitted online assessment.

    mcq → scan → grade → verify → aggregate → END

Multiple-choice answers are graded in code against the answer key: no model. Each open answer is split into
lines and scanned for injection; the model grades every rubric point 0, 1 or 2 with a quote from the answer.

Grading the same attempt again must give the same score, so each open answer is graded on its own, twice,
independently. A grading that skips a point or quotes words that aren't in the answer is asked once more for
just those points. Where the two gradings agree on every point, that is the grade; where they differ, a third
grading decides each point by the median. `verify` keeps a point only if its quote is really in the answer
and not on a line the scan flagged (ADR 0003); a point without a verified quote scores 0 and is flagged.
Blank answers score 0 without a model call. Every question carries the same weight: an MCQ is 0 or 1, an
open answer is its share of rubric points. The score is 100 times their mean, so unanswered questions count as 0.

The graph is pure: no database, no network beyond the model (app/domain/grading.py stores the grade).
"""

from __future__ import annotations

import asyncio
import logging
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai import injection
from hirevine_ai.evidence import locate
from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import GRADE_SYSTEM, PROMPT_VERSIONS, OpenGrades, grade_prompt

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

GRADINGS = 2  # independent gradings per answer; a third breaks ties
MAX_CONCURRENT_CALLS = 4  # model calls at once for one attempt
MAX_ANSWER_CHARS = 6000
# Instruction-like lines in an answer are flagged; repeated words are normal in explanations, so the
# resume scanner's keyword-stuffing rule doesn't apply here.
INSTRUCTION_KINDS = set(injection.PATTERNS)


class State(TypedDict, total=False):
    # Input: questions with keys and rubrics, and answers by question id ({choice} or {text}).
    questions: list[dict[str, Any]]
    answers: dict[str, dict[str, Any]]
    # Work
    items: list[dict[str, Any]]  # one per question, in order
    open_items: list[dict[str, Any]]
    draft: dict[int, dict[str, Any]]  # question number -> {points: {n: {met, quote}}, feedback, unverified}
    first_try_claimed: int  # points given credit by a first grading call
    first_try_valid: int  # of those, the ones whose quote was found in the answer
    model_calls: int
    # Output
    results: list[dict[str, Any]]
    score: float
    summary: dict[str, Any]
    flags: list[str]


def lines_of(text: str | None) -> list[str]:
    return [ln.rstrip() for ln in (text or "")[:MAX_ANSWER_CHARS].splitlines() if ln.strip()]


def do_mcq(state: State) -> State:
    items: list[dict[str, Any]] = []
    for n, q in enumerate(state["questions"], start=1):
        a = state["answers"].get(str(q["id"])) or {}
        item: dict[str, Any] = {"number": n, "question_id": str(q["id"]), "kind": q["kind"], "prompt": q["prompt"],
                                "skill": q.get("skill", ""), "difficulty": q.get("difficulty", "medium")}
        if q["kind"] == "mcq":
            choice = a.get("choice")
            choice = choice if isinstance(choice, int) and 0 <= choice < len(q["options"]) else None
            item |= {"options": q["options"], "answer_index": q["answer_index"], "choice": choice,
                     "explanation": q.get("explanation", ""), "answered": choice is not None,
                     "correct": choice == q["answer_index"], "value": 1.0 if choice == q["answer_index"] else 0.0}
        else:
            item |= {"rubric": q["rubric"], "text": (a.get("text") or "")[:MAX_ANSWER_CHARS],
                     "lines": lines_of(a.get("text")), "answered": bool(lines_of(a.get("text")))}
        items.append(item)
    return {"items": items, "draft": {}, "retried": False}


def do_scan(state: State) -> State:
    open_items = []
    for it in state["items"]:
        if it["kind"] != "open":
            continue
        flags = [f for f in injection.scan(it["lines"]) if f["kind"] in INSTRUCTION_KINDS]
        it["injection_flags"] = flags
        if it["answered"]:
            open_items.append(it)
    return {"items": state["items"], "open_items": open_items}


async def _call(item: dict[str, Any], retry: list[tuple[int, int, str]] | None = None) -> dict[int, dict[str, Any]]:
    """One grading call for one answer: rubric point -> {met, quote}, plus the feedback under key 0."""
    try:
        out: OpenGrades = await structured("oa_grade", OpenGrades).ainvoke(
            [system(GRADE_SYSTEM), human(grade_prompt([item], retry))])
    except Exception as e:  # cut off at the length limit, bad shape, timeout: the model's own retries are spent
        log.warning("oa_grade call failed (%s: %.120s); asking again", type(e).__name__, e)
        return {"points": {}, "feedback": ""}  # counts as a grading with nothing in it; the caller asks again
    points: dict[int, dict[str, Any]] = {}
    feedback = ""
    for g in out.grades:
        if g.question != item["number"]:
            continue
        feedback = feedback or g.feedback
        for p in g.points:
            if 1 <= p.point <= len(item["rubric"]) and p.point not in points:
                points[p.point] = {"met": p.met, "quote": p.quote}
    return {"points": points, "feedback": feedback}


def _verified(p: dict[str, Any], lines: list[str]) -> bool:
    return p["met"] == 0 or locate(p["quote"], lines) is not None


class _Grader:
    """Grades one attempt's open answers, counting calls and first-try quote checks."""

    def __init__(self) -> None:
        self.limit = asyncio.Semaphore(MAX_CONCURRENT_CALLS)
        self.calls = 0
        self.claimed = 0
        self.valid = 0

    async def call(self, item: dict[str, Any], retry: list[tuple[int, int, str]] | None = None
                   ) -> dict[str, Any]:
        async with self.limit:
            self.calls += 1
            return await _call(item, retry)

    async def grading(self, item: dict[str, Any]) -> dict[str, Any]:
        """One independent grading: a call, then one more for any point it skipped or quoted wrongly."""
        g = await self.call(item)
        points = g["points"]
        credited = [p for p in points.values() if p["met"] > 0]
        self.claimed += len(credited)
        self.valid += sum(1 for p in credited if _verified(p, item["lines"]))
        n = item["number"]
        redo = [(n, j, points[j]["quote"] if j in points else "") for j in range(1, len(item["rubric"]) + 1)
                if j not in points or not _verified(points[j], item["lines"])]
        if redo:
            again = await self.call(item, redo)
            for _, j, _ in redo:
                if j in again["points"]:
                    points[j] = again["points"][j]
        return {"points": points, "feedback": g["feedback"]}

    async def answer(self, item: dict[str, Any]) -> dict[str, Any] | None:
        """Two gradings; a third when they disagree. Each point takes the median of what was given, counting a
        missing point or an unverified quote as 0."""
        runs = list(await asyncio.gather(*(self.grading(item) for _ in range(GRADINGS))))
        rubric = range(1, len(item["rubric"]) + 1)
        if not any(r["points"] for r in runs):
            return None

        def met(run: dict[str, Any], j: int) -> int:
            p = run["points"].get(j)
            return p["met"] if p and _verified(p, item["lines"]) else 0

        if any(len({met(r, j) for r in runs}) > 1 for j in rubric):
            runs.append(await self.grading(item))
        points: dict[int, dict[str, Any]] = {}
        unverified = False
        for j in rubric:
            mets = sorted(met(r, j) for r in runs)
            target = mets[len(mets) // 2]
            chosen = next((r["points"][j] for r in runs if met(r, j) == target and j in r["points"]),
                          {"met": 0, "quote": ""})
            points[j] = chosen if target > 0 else {"met": 0, "quote": ""}
            # Credit claimed without words from the answer, and not given: the manager should know.
            unverified |= target == 0 and any(
                j in r["points"] and not _verified(r["points"][j], item["lines"]) for r in runs)
        feedback = next((r["feedback"] for r in runs if r["feedback"]), "")
        return {"points": points, "feedback": feedback, "unverified": unverified}


async def do_grade(state: State) -> State:
    grader = _Grader()
    items = state["open_items"]
    graded = await asyncio.gather(*(grader.answer(it) for it in items))
    # An answer no grading call could grade at all stays out of the draft: verify flags it not_graded.
    draft = {it["number"]: g for it, g in zip(items, graded, strict=True) if g is not None}
    return {"draft": draft, "first_try_claimed": grader.claimed, "first_try_valid": grader.valid,
            "model_calls": grader.calls}


def do_verify(state: State) -> State:
    flags: set[str] = set()
    for it in state["items"]:
        if it["kind"] != "open":
            continue
        flagged = {int(f["line_no"]) for f in it.get("injection_flags", []) if f.get("line_no")}
        if flagged:
            flags.add("possible_injection")
        g = state["draft"].get(it["number"])
        points = []
        for j, name in enumerate(it["rubric"], start=1):
            p = (g or {}).get("points", {}).get(j) or {"met": 0, "quote": ""}
            line_no = locate(p["quote"], it["lines"]) if p["met"] > 0 and p["quote"] else None
            if line_no is not None and line_no in flagged:
                flags.add("flagged_quote")  # an instruction-like line is not evidence
                line_no = None
            verified = line_no is not None
            if p["met"] > 0 and not verified:
                flags.add("no_evidence")
            points.append({"point": name, "met": p["met"] if verified else 0,
                           "quote": p["quote"] if verified else "", "verified": verified})
        if (g or {}).get("unverified"):
            flags.add("no_evidence")  # credit claimed without the answer's words
        it["points"] = points
        it["feedback"] = (g or {}).get("feedback", "" if it["answered"] else "No answer.")
        it["value"] = round(sum(p["met"] for p in points) / (2 * len(points)), 3) if points else 0.0
        if it["answered"] and g is None:
            flags.add("not_graded")
    return {"items": state["items"], "flags": sorted(flags)}


def do_aggregate(state: State) -> State:
    items = state["items"]
    total = len(items)
    score = round(100 * sum(it["value"] for it in items) / total, 1) if total else 0.0
    mcqs = [it for it in items if it["kind"] == "mcq"]
    opens = [it for it in items if it["kind"] == "open"]
    skills: dict[str, list[float]] = {}
    for it in items:
        skills.setdefault(it["skill"] or "General", []).append(it["value"])
    summary = {
        "mcq_correct": sum(1 for it in mcqs if it["correct"]), "mcq_total": len(mcqs),
        "open_points": sum(p["met"] for it in opens for p in it["points"]),
        "open_max": sum(2 * len(it["points"]) for it in opens),
        "answered": sum(1 for it in items if it["answered"]), "total": total,
        "skills": [{"skill": s, "score": round(100 * sum(v) / len(v), 1), "questions": len(v)}
                   for s, v in sorted(skills.items())],
    }
    results = []
    for it in items:
        r = {k: it[k] for k in ("number", "question_id", "kind", "prompt", "skill", "difficulty", "answered", "value")}
        if it["kind"] == "mcq":
            r |= {k: it[k] for k in ("options", "answer_index", "choice", "correct", "explanation")}
        else:
            r |= {"text": it["text"], "points": it["points"], "feedback": it["feedback"],
                  "injection_flags": it.get("injection_flags", [])}
        results.append(r)
    return {"results": results, "score": score, "summary": summary}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("mcq", do_mcq)
    g.add_node("scan", do_scan)
    g.add_node("grade", do_grade)
    g.add_node("verify", do_verify)
    g.add_node("aggregate", do_aggregate)
    g.add_edge(START, "mcq")
    g.add_edge("mcq", "scan")
    g.add_edge("scan", "grade")
    g.add_edge("grade", "verify")
    g.add_edge("verify", "aggregate")
    g.add_edge("aggregate", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def grade(questions: list[dict[str, Any]], answers: dict[str, dict[str, Any]]) -> State:
    return await graph().ainvoke({"questions": questions, "answers": answers})


def model_label() -> str:
    primary, fallback = models_for("oa_grade")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"oa_grade@{PROMPT_VERSIONS['oa_grade']}"
