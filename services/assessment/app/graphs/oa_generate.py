"""oa_generate: the question pool for one listing's online assessment.

    plan → draft → check → dedupe (→ top_up → check → dedupe, once) → END

`plan` works out how many multiple-choice and open questions the pool needs: half as many again as each
candidate answers (at least three more, at most 25 more), so candidates get different draws. Difficulty
"mixed" splits 30% easy, 50% medium and 20% hard. `draft` asks the model in small batches, one kind and
difficulty per batch, spreading the listing's skills across batches. `check` keeps a multiple-choice question
only if its options are distinct and a second, blind model call picks the same answer as the key; an open
question needs two to five rubric points. `dedupe` drops repeats. If the pool is still short of what one
candidate needs, `top_up` drafts the difference once more.

The graph is pure: no database, no network beyond the model. The assessment service loads its inputs and
stores the pool (app/domain/pools.py).
"""

from __future__ import annotations

import asyncio
import math
import re
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import (
    CHECK_SYSTEM,
    GENERATE_SYSTEM,
    PROMPT_VERSIONS,
    McqBatch,
    McqSolutions,
    OpenBatch,
    check_prompt,
    generate_prompt,
)

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

MIXED = {"easy": 0.3, "medium": 0.5, "hard": 0.2}
BATCH = {"mcq": 8, "open": 4}
CHECK_CHUNK = 20
_WORD = re.compile(r"[a-z0-9]+")
_SKILL_LABEL = re.compile(r"^\W*skill\s*:.*?(?:\*\*|\s[-–—]\s|\.\s|\n|$)\s*", re.I)
MIN_PROMPT_CHARS = 10


class State(TypedDict, total=False):
    # Input
    title: str
    description: str
    skills: list[str]
    question_count: int
    mcq_share: int
    difficulty: str
    # Work
    need: dict[str, int]  # per candidate, by kind
    target: dict[str, int]  # in the pool, by kind
    batches: list[dict[str, Any]]
    drafts: list[dict[str, Any]]
    questions: list[dict[str, Any]]
    dropped: list[dict[str, str]]
    rounds: int


# ---- planning (code) ------------------------------------------------------------------------------


def per_candidate(question_count: int, mcq_share: int) -> dict[str, int]:
    mcq = round(question_count * mcq_share / 100)
    return {"mcq": mcq, "open": question_count - mcq}


def pool_size(n: int) -> int:
    if n <= 0:
        return 0
    return min(n + 25, max(n + 3, math.ceil(n * 1.5)))


def split(n: int, difficulty: str) -> dict[str, int]:
    """n questions across difficulties: all of one, or the mixed shares by largest remainder."""
    if difficulty in ("easy", "medium", "hard"):
        return {difficulty: n}
    raw = {d: n * share for d, share in MIXED.items()}
    out = {d: int(v) for d, v in raw.items()}
    for d in sorted(raw, key=lambda d: raw[d] - out[d], reverse=True)[: n - sum(out.values())]:
        out[d] += 1
    return {d: c for d, c in out.items() if c}


def plan_batches(target: dict[str, int], difficulty: str, skills: list[str]) -> list[dict[str, Any]]:
    batches: list[dict[str, Any]] = []
    for kind in ("mcq", "open"):
        for diff, count in split(target.get(kind, 0), difficulty).items():
            while count > 0:
                n = min(BATCH[kind], count)
                batches.append({"kind": kind, "difficulty": diff, "n": n})
                count -= n
    # Rotate the skill list per batch so small batches don't all start with the first skill.
    for i, b in enumerate(batches):
        k = i % max(1, len(skills))
        b["skills"] = skills[k:] + skills[:k]
    return batches


def do_plan(state: State) -> State:
    need = per_candidate(state["question_count"], state["mcq_share"])
    target = {k: pool_size(v) for k, v in need.items()}
    skills = state["skills"] or [state["title"]]
    return {"need": need, "target": target, "batches": plan_batches(target, state["difficulty"], skills),
            "drafts": [], "questions": [], "dropped": [], "rounds": 0}


# ---- drafting (model) -----------------------------------------------------------------------------


async def _draft(state: State, batch: dict[str, Any], avoid: list[str]) -> list[dict[str, Any]]:
    kind = batch["kind"]
    schema = McqBatch if kind == "mcq" else OpenBatch
    msgs = [system(GENERATE_SYSTEM), human(generate_prompt(
        state["title"], state["description"], batch["skills"], kind, batch["difficulty"], batch["n"], avoid))]
    out = await structured("oa_generate", schema).ainvoke(msgs)
    return [{**q.model_dump(), "kind": kind, "difficulty": batch["difficulty"]} for q in out.questions[: batch["n"]]]


async def do_draft(state: State) -> State:
    avoid = [q["prompt"] for q in state.get("questions") or []]
    results = await asyncio.gather(*(_draft(state, b, avoid) for b in state["batches"]))
    return {"drafts": [q for batch in results for q in batch]}


# ---- checks (code, then a blind solver for answer keys) -------------------------------------------


def _norm(text: str) -> str:
    return " ".join(_WORD.findall(text.lower()))


def without_label(prompt: str) -> str:
    """The question without a "Skill: PostgreSQL –" in front, which models sometimes copy from the skill list."""
    return _SKILL_LABEL.sub("", prompt, count=1).strip()


def shape_problem(q: dict[str, Any], skills: list[str]) -> str | None:
    if len(q["prompt"]) < MIN_PROMPT_CHARS:
        return "names a skill but asks nothing"
    if q["kind"] == "mcq":
        opts = [_norm(o) for o in q["options"]]
        if len(opts) != 4 or len(set(opts)) != 4 or not all(opts):
            return "options are not four distinct answers"
        if not 0 <= int(q["answer_index"]) < 4:
            return "answer key out of range"
        if any(re.search(r"\b(?:all|none) of the above\b", o) for o in opts):
            return "uses all or none of the above"
    else:
        points = [_norm(p) for p in q["rubric"]]
        if not 2 <= len(points) <= 5 or len(set(points)) != len(points):
            return "rubric needs two to five distinct points"
    return None


def _skill_of(q: dict[str, Any], skills: list[str]) -> str:
    """The listing skill the question names, matched loosely; otherwise the model's own words."""
    want = _norm(q.get("skill", ""))
    for s in skills:
        if _norm(s) == want:
            return s
    for s in skills:
        if want and (want in _norm(s) or _norm(s) in want):
            return s
    return q.get("skill", "")[:80]


async def _solve(chunk: list[dict[str, Any]]) -> dict[int, int]:
    out = await structured("oa_check", McqSolutions).ainvoke(
        [system(CHECK_SYSTEM), human(check_prompt(chunk))])
    return {a.number: a.answer_index for a in out.answers}


async def do_check(state: State) -> State:
    skills = state["skills"]
    kept: list[dict[str, Any]] = []
    dropped = list(state.get("dropped") or [])
    mcqs: list[dict[str, Any]] = []
    for draft in state["drafts"]:
        q = {**draft, "prompt": without_label(draft["prompt"])}
        if problem := shape_problem(q, skills):
            dropped.append({"prompt": draft["prompt"][:200], "reason": problem})
            continue
        q = {**q, "skill": _skill_of(q, skills)}
        (mcqs if q["kind"] == "mcq" else kept).append(q)
    chunks = [mcqs[i:i + CHECK_CHUNK] for i in range(0, len(mcqs), CHECK_CHUNK)]
    solved = await asyncio.gather(*(_solve(c) for c in chunks))
    for chunk, answers in zip(chunks, solved, strict=True):
        for i, q in enumerate(chunk, start=1):
            if answers.get(i) == q["answer_index"]:
                kept.append(q)
            else:
                dropped.append({"prompt": q["prompt"][:200], "reason": "answer key not confirmed by a blind check"})
    return {"drafts": kept, "dropped": dropped}


# ---- dedupe and top-up ----------------------------------------------------------------------------


def _similar(a: str, b: str) -> bool:
    wa, wb = set(_norm(a).split()), set(_norm(b).split())
    if not wa or not wb:
        return False
    return len(wa & wb) / len(wa | wb) >= 0.8


def do_dedupe(state: State) -> State:
    questions = list(state.get("questions") or [])
    dropped = list(state.get("dropped") or [])
    counts = {k: sum(1 for q in questions if q["kind"] == k) for k in ("mcq", "open")}
    for q in state["drafts"]:
        if any(_similar(q["prompt"], p["prompt"]) for p in questions):
            dropped.append({"prompt": q["prompt"][:200], "reason": "repeats another question"})
            continue
        if counts[q["kind"]] >= state["target"][q["kind"]]:
            continue  # more than the pool needs
        questions.append(q)
        counts[q["kind"]] += 1
    return {"questions": questions, "dropped": dropped, "drafts": [], "rounds": state.get("rounds", 0) + 1}


def shortfall(state: State) -> dict[str, int]:
    have = {k: sum(1 for q in state["questions"] if q["kind"] == k) for k in ("mcq", "open")}
    return {k: state["target"][k] - have[k] for k in ("mcq", "open") if have[k] < state["need"][k]}


def after_dedupe(state: State) -> str:
    from langgraph.graph import END

    return "top_up" if shortfall(state) and state["rounds"] < 2 else END


def do_top_up(state: State) -> State:
    short = shortfall(state)
    target = {"mcq": short.get("mcq", 0), "open": short.get("open", 0)}
    return {"batches": plan_batches(target, state["difficulty"], state["skills"] or [state["title"]])}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("plan", do_plan)
    g.add_node("draft", do_draft)
    g.add_node("check", do_check)
    g.add_node("dedupe", do_dedupe)
    g.add_node("top_up", do_top_up)
    g.add_edge(START, "plan")
    g.add_edge("plan", "draft")
    g.add_edge("draft", "check")
    g.add_edge("check", "dedupe")
    g.add_conditional_edges("dedupe", after_dedupe, {"top_up": "top_up", END: END})
    g.add_edge("top_up", "draft")
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


class NotEnoughQuestions(Exception):
    def __init__(self, need: dict[str, int], have: dict[str, int]) -> None:
        super().__init__(f"needed {need}, kept {have}")
        self.need, self.have = need, have


async def generate(*, title: str, description: str, skills: list[str], question_count: int, mcq_share: int,
                   difficulty: str) -> State:
    """The pool, or NotEnoughQuestions when the checks left fewer than one candidate needs."""
    out: State = await graph().ainvoke({
        "title": title, "description": description, "skills": skills[:10], "question_count": question_count,
        "mcq_share": mcq_share, "difficulty": difficulty})
    have = {k: sum(1 for q in out["questions"] if q["kind"] == k) for k in ("mcq", "open")}
    if any(have[k] < out["need"][k] for k in have):
        raise NotEnoughQuestions(out["need"], have)
    return out


def model_label() -> str:
    primary, fallback = models_for("oa_generate")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"oa_generate@{PROMPT_VERSIONS['oa_generate']},oa_check@{PROMPT_VERSIONS['oa_check']}"
