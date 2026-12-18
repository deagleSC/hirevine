"""oa_grade: one candidate's submitted online assessment.

    mcq → scan → grade → verify (→ grade the failed points once more → verify) → aggregate → END

Multiple-choice answers are graded in code against the answer key: no model. Each open answer is split into
lines and scanned for injection; the model grades every rubric point 0, 1 or 2 with a quote from the answer.
`verify` keeps a point only if its quote is really in the answer and not on a line the scan flagged
(ADR 0003); a point without a verified quote scores 0 and is flagged. Blank answers score 0 without a model
call. Every question carries the same weight: an MCQ is 0 or 1, an open answer is its share of rubric
points. The score is 100 times their mean, so unanswered questions count as 0.

The graph is pure: no database, no network beyond the model (app/domain/grading.py stores the grade).
"""

from __future__ import annotations

import asyncio
from typing import Any, TypedDict

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph

from hirevine_ai import injection
from hirevine_ai.evidence import locate
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import GRADE_SYSTEM, PROMPT_VERSIONS, OpenGrades, grade_prompt

GRADE_BATCH = 5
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
    draft: dict[int, dict[str, Any]]  # question number -> {points: {n: {met, quote}}, feedback}
    first_try_claimed: int
    first_try_valid: int
    retried: bool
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


async def _grade(items: list[dict[str, Any]], retry: list[tuple[int, int, str]] | None = None
                 ) -> dict[int, dict[str, Any]]:
    out: OpenGrades = await structured("oa_grade", OpenGrades).ainvoke(
        [SystemMessage(GRADE_SYSTEM), HumanMessage(grade_prompt(items, retry))])
    by_number = {it["number"]: it for it in items}
    got: dict[int, dict[str, Any]] = {}
    for g in out.grades:
        it = by_number.get(g.question)
        if it is None or g.question in got:
            continue
        points: dict[int, dict[str, Any]] = {}
        for p in g.points:
            if 1 <= p.point <= len(it["rubric"]) and p.point not in points:
                points[p.point] = {"met": p.met, "quote": p.quote}
        got[g.question] = {"points": points, "feedback": g.feedback}
    return got


def _failed(state: State) -> list[tuple[int, int, str]]:
    lines = {it["number"]: it["lines"] for it in state["open_items"]}
    out = []
    for number, g in state["draft"].items():
        for point, p in g["points"].items():
            if p["met"] > 0 and locate(p["quote"], lines[number]) is None:
                out.append((number, point, p["quote"]))
    return out


async def do_grade(state: State) -> State:
    items = state["open_items"]
    batches = [items[i:i + GRADE_BATCH] for i in range(0, len(items), GRADE_BATCH)]
    draft: dict[int, dict[str, Any]] = {}
    for part in await asyncio.gather(*(_grade(b) for b in batches)):
        draft |= part
    claimed = sum(1 for g in draft.values() for p in g["points"].values() if p["met"] > 0)
    state_after = {**state, "draft": draft}
    return {"draft": draft, "first_try_claimed": claimed,
            "first_try_valid": claimed - len(_failed(state_after))}  # type: ignore[arg-type]


def after_grade(state: State) -> str:
    return "retry" if not state.get("retried") and _failed(state) else "verify"


async def do_retry(state: State) -> State:
    """One more call for the points whose quotes weren't found, telling the model which quotes failed."""
    failed = _failed(state)
    numbers = {n for n, _, _ in failed}
    items = [it for it in state["open_items"] if it["number"] in numbers]
    again = await _grade(items, failed)
    draft = {n: {"points": dict(g["points"]), "feedback": g["feedback"]} for n, g in state["draft"].items()}
    for n, point, _ in failed:
        if (p := again.get(n, {}).get("points", {}).get(point)) is not None:
            draft[n]["points"][point] = p
    return {"draft": draft, "retried": True}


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
    g = StateGraph(State)
    g.add_node("mcq", do_mcq)
    g.add_node("scan", do_scan)
    g.add_node("grade", do_grade)
    g.add_node("retry", do_retry)
    g.add_node("verify", do_verify)
    g.add_node("aggregate", do_aggregate)
    g.add_edge(START, "mcq")
    g.add_edge("mcq", "scan")
    g.add_edge("scan", "grade")
    g.add_conditional_edges("grade", after_grade, {"retry": "retry", "verify": "verify"})
    g.add_edge("retry", "verify")
    g.add_edge("verify", "aggregate")
    g.add_edge("aggregate", END)
    return g.compile()


GRAPH = build_graph()


async def grade(questions: list[dict[str, Any]], answers: dict[str, dict[str, Any]]) -> State:
    return await GRAPH.ainvoke({"questions": questions, "answers": answers})


def model_label() -> str:
    primary, fallback = models_for("oa_grade")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"oa_grade@{PROMPT_VERSIONS['oa_grade']}"
