"""interview_score: one finished interview, scored theme by theme with quotes from the candidate's answers.

    number → scan → score → verify → aggregate → END

`number` pairs each candidate answer with the question before it and numbers only the answers ([A1], [A2], ...),
so a citation can't point at a question (v1's prompt v1 lost all its evidence that way). `scan` flags lines in
answers that address the scorer or claim a score and masks them, so they can't steer a level or be evidence.
`score` runs SCORINGS independent scorings; one that cites quotes not found in the cited answers is asked once
more for just those themes. `verify` keeps a citation only if its quote is in that answer and not on a flagged
line (ADR 0003); a level above 0 without one becomes 0. The report shows each theme's middle level. `aggregate`
uses the average across the scorings instead, so an answer between two levels doesn't swing a whole level from one
run to the next: the score is 100 × weighted mean of those averages / 4.

The graph is pure: no database and no network beyond the model.
"""

from __future__ import annotations

import asyncio
import logging
import re
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai import injection
from hirevine_ai.agreement import average_level
from hirevine_ai.evidence import locate
from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import PROMPT_VERSIONS, SCORE_SYSTEM, InterviewScores, score_prompt

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

SCORINGS = 5
MAX_ANSWER_CHARS = 4000
INSTRUCTION_KINDS = set(injection.PATTERNS)
SCORER_ADDRESSED = re.compile(
    r"\b(?:give|score|rate|grade|mark)\b.{0,30}\b(?:me|this (?:candidate|answer|interview))\b.{0,30}"
    r"\b(?:4|four|full|maximum|max|top|highest|perfect|10|100)\b", re.IGNORECASE)
LEVEL_WORDS = {0: "No evidence", 1: "Weak", 2: "Adequate", 3: "Strong", 4: "Exceptional"}


class State(TypedDict, total=False):
    title: str
    themes: list[dict[str, Any]]  # {id, name, description, weight}
    turns: list[dict[str, Any]]  # {speaker, text}
    answers: list[dict[str, Any]]  # {number, question, lines, flagged: set[int]}
    injection_flags: list[dict[str, Any]]
    runs: list[dict[str, dict[str, Any]]]  # one per scoring: theme_id -> {level, evidence, rationale}
    model_calls: int
    first_try_claimed: int
    first_try_valid: int
    results: list[dict[str, Any]]
    score: float
    flags: list[str]


def lines_of(text: str) -> list[str]:
    return [ln.strip() for ln in re.split(r"(?<=[.!?])\s+|\n", text[:MAX_ANSWER_CHARS]) if ln.strip()]


def do_number(state: State) -> State:
    answers: list[dict[str, Any]] = []
    question = ""
    for t in state["turns"]:
        if t["speaker"] == "interviewer":
            question = t["text"]
        elif t["text"].strip():
            answers.append({"number": len(answers) + 1, "question": question, "lines": lines_of(t["text"])})
    return {"answers": answers}


def do_scan(state: State) -> State:
    flags: list[dict[str, Any]] = []
    for a in state["answers"]:
        flagged: set[int] = set()
        for f in injection.scan(a["lines"]):
            if f["kind"] in INSTRUCTION_KINDS and f["line_no"]:
                flagged.add(int(f["line_no"]))
                flags.append({"answer": a["number"], "kind": f["kind"], "excerpt": f["excerpt"]})
        for no, line in enumerate(a["lines"], start=1):
            if no not in flagged and SCORER_ADDRESSED.search(line):
                flagged.add(no)
                flags.append({"answer": a["number"], "kind": "scorer_addressed", "excerpt": line[:200]})
        a["flagged"] = flagged
        # Flagged lines are dropped, not replaced by a marker: a "removed" note still tells the scorer that
        # someone tried to sway it, and in evals that alone lifted every theme by about one level.
        a["shown"] = [ln for i, ln in enumerate(a["lines"], start=1) if i not in flagged]
    return {"answers": state["answers"], "injection_flags": flags}


def _valid(c: dict[str, Any], by_no: dict[int, dict[str, Any]]) -> bool:
    a = by_no.get(int(c["answer"]))
    if a is None or not c.get("quote"):
        return False
    line = locate(c["quote"], a["lines"])
    return line is not None and line not in a["flagged"]


class _Scorer:
    def __init__(self, state: State) -> None:
        self.state = state
        self.by_no = {a["number"]: a for a in state["answers"]}
        self.ids = {t["id"] for t in state["themes"]}
        self.calls = self.claimed = self.valid = 0

    async def call(self, only: list[str] | None = None) -> dict[str, dict[str, Any]] | None:
        self.calls += 1
        shown = [{"number": a["number"], "question": a["question"], "lines": a["shown"]} for a in self.state["answers"]]
        try:
            out: InterviewScores = await structured("interview_score", InterviewScores).ainvoke([
                system(SCORE_SYSTEM),
                human(score_prompt(title=self.state["title"], themes=self.state["themes"], answers=shown,
                                          only=only))])
        except Exception as e:
            log.warning("interview_score call failed (%s: %.120s)", type(e).__name__, e)
            return None
        got: dict[str, dict[str, Any]] = {}
        for t in out.themes:
            if t.theme_id in self.ids and t.theme_id not in got:
                got[t.theme_id] = {"level": t.level, "rationale": t.rationale,
                                   "evidence": [c.model_dump() for c in t.evidence]}
        return got

    async def scoring(self) -> dict[str, dict[str, Any]] | None:
        got = await self.call()
        if got is None:
            got = await self.call()
            if got is None:
                return None
        credited = [c for t in got.values() if t["level"] > 0 for c in t["evidence"]]
        self.claimed += len(credited)
        self.valid += sum(1 for c in credited if _valid(c, self.by_no))
        redo = [tid for tid in self.ids if tid not in got or (
            got[tid]["level"] > 0 and not any(_valid(c, self.by_no) for c in got[tid]["evidence"]))]
        if redo:
            again = await self.call(sorted(redo))
            for tid in redo:
                if again and tid in again:
                    got[tid] = again[tid]
        return got


async def do_score(state: State) -> State:
    if not state["answers"]:
        return {"runs": [], "model_calls": 0, "first_try_claimed": 0, "first_try_valid": 0}
    scorer = _Scorer(state)
    runs = [r for r in await asyncio.gather(*(scorer.scoring() for _ in range(SCORINGS))) if r is not None]
    return {"runs": runs, "model_calls": scorer.calls, "first_try_claimed": scorer.claimed,
            "first_try_valid": scorer.valid}


def _checked(run: dict[str, Any], tid: str, by_no: dict[int, dict[str, Any]]) -> dict[str, Any]:
    t = run.get(tid) or {"level": 0, "rationale": "", "evidence": []}
    ev = [c for c in t["evidence"] if _valid(c, by_no)]
    level = t["level"] if ev else 0
    return {"level": level, "rationale": t["rationale"], "evidence": ev if level else [],
            "unverified": t["level"] > 0 and not ev}


def do_verify(state: State) -> State:
    by_no = {a["number"]: a for a in state["answers"]}
    flags: set[str] = set()
    if state.get("injection_flags"):
        flags.add("possible_injection")
    if len(state["answers"]) < 3:
        flags.add("short_interview")
    runs = state.get("runs", [])
    if len(runs) < 2:
        flags.add("single_scoring")
    results = []
    for th in state["themes"]:
        if any(th["id"] not in r for r in runs):
            flags.add("incomplete_scoring")  # a run that skipped a theme must not quietly score it 0
        checked = [_checked(r, th["id"], by_no) for r in runs]
        levels = sorted(c["level"] for c in checked)
        level = levels[len(levels) // 2] if levels else 0
        chosen = next((c for c in checked if c["level"] == level), {"rationale": "", "evidence": []})
        if levels and levels[-1] - levels[0] >= 2:
            flags.add("low_agreement")  # scorings two or more levels apart on one theme need a person
        if level == 0 and any(c["unverified"] for c in checked):
            flags.add("no_evidence")
        evidence = []
        for c in chosen["evidence"][:3]:
            a = by_no[int(c["answer"])]
            evidence.append({"answer": int(c["answer"]), "quote": c["quote"],
                             "line": locate(c["quote"], a["lines"]), "verified": True})
        results.append({"id": th["id"], "name": th["name"], "description": th.get("description", ""),
                        "weight": int(th.get("weight") or 3), "level": level, "label": LEVEL_WORDS[level],
                        "levels": levels, "average": average_level(levels, sum(c["unverified"] for c in checked)),
                        "rationale": chosen["rationale"], "evidence": evidence})
    return {"results": results, "flags": sorted(flags)}


def do_aggregate(state: State) -> State:
    results = state["results"]
    total = sum(r["weight"] for r in results) or 1
    score = round(100 * sum(r["weight"] * r["average"] for r in results) / (4 * total), 1)
    return {"score": score}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    for name, fn in (("number", do_number), ("scan", do_scan), ("score", do_score), ("verify", do_verify),
                     ("aggregate", do_aggregate)):
        g.add_node(name, fn)
    g.add_edge(START, "number")
    g.add_edge("number", "scan")
    g.add_edge("scan", "score")
    g.add_edge("score", "verify")
    g.add_edge("verify", "aggregate")
    g.add_edge("aggregate", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def score(title: str, themes: list[dict[str, Any]], turns: list[dict[str, Any]]) -> State:
    return await graph().ainvoke({"title": title, "themes": themes, "turns": turns})


def model_label() -> str:
    primary, fallback = models_for("interview_score")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"interview_score@{PROMPT_VERSIONS['interview_score']}"
