"""interview_plan: what the interviewer covers with one candidate.

    clean_context → draft → check → END

Inputs are gathered by app/domain/plans.py: the listing (title, JD, the interview node's focus areas, duration and
the hiring team's notes), resume analysis evidence (criteria scores) and resume excerpts found for each focus
area. `clean_context` removes lines of the notes that screen on protected traits (the rule-based policy scan from
hirevine_pipeline). `draft` asks the model for themes and seed questions. `check` drops questions that touch a
protected trait, trims to the theme count, and fills anything missing from the focus areas, so the plan is
always usable. If the model fails, the plan is built from the focus areas alone (`fallback`).

The graph is pure: no database and no network beyond the model.
"""

from __future__ import annotations

import logging
import re
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured
from hirevine_pipeline.policy import scan

from app.graphs.schemas import PLAN_SYSTEM, PROMPT_VERSIONS, PROTECTED_QUESTION, PlanDraft, plan_prompt

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

GENERIC_SEEDS = [
    "Tell me about a recent piece of work where you used {t}. What was your part, and what would you do differently?",
    "Walk me through a hard problem you solved involving {t}. How did you find the cause and decide on a fix?",
]


class State(TypedDict, total=False):
    title: str
    description: str
    focus_areas: list[str]
    context: str
    criteria: list[dict[str, Any]]
    excerpts: list[dict[str, Any]]  # {idx, text, area}
    duration: int
    use_model: bool
    # Work and output
    context_clean: str
    context_flags: list[dict[str, Any]]
    draft: list[dict[str, Any]] | None
    themes: list[dict[str, Any]]
    status: str


def theme_count(duration: int) -> int:
    return 3 if duration <= 15 else 4 if duration <= 30 else 5


def slug(name: str, taken: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:24] or "theme"
    out, n = base, 2
    while out in taken:
        out, n = f"{base[:20]}-{n}", n + 1
    taken.add(out)
    return out


def do_clean_context(state: State) -> State:
    text = state.get("context") or ""
    flags = scan("context", text)
    for f in flags:
        text = text.replace(f.quote, "")
    return {"context_clean": " ".join(text.split()),
            "context_flags": [{"quote": f.quote, "category": f.category, "reason": f.reason} for f in flags]}


async def do_draft(state: State) -> State:
    if not state.get("use_model", True):
        return {"draft": None}
    try:
        out: PlanDraft = await structured("interview_plan", PlanDraft).ainvoke([
            system(PLAN_SYSTEM),
            human(plan_prompt(title=state["title"], description=state.get("description", ""),
                                     focus_areas=state.get("focus_areas", []), context=state["context_clean"],
                                     criteria=state.get("criteria", []),
                                     excerpts=[e["text"] for e in state.get("excerpts", [])][:6],
                                     theme_count=theme_count(state["duration"]), duration=state["duration"]))])
        return {"draft": [t.model_dump() for t in out.themes]}
    except Exception as e:
        log.warning("interview_plan failed (%s: %.120s); planning from the focus areas", type(e).__name__, e)
        return {"draft": None}


def _topics(state: State) -> list[str]:
    """Focus areas first, then the requirements the resume analysis found weakest."""
    topics = list(state.get("focus_areas") or [])
    crit = sorted(state.get("criteria") or [], key=lambda c: (c.get("score") or 0, -int(c.get("weight") or 3)))
    for c in crit:
        if c["name"].casefold() not in {t.casefold() for t in topics}:
            topics.append(c["name"])
    return topics or ["your recent work"]


def _refs(state: State, name: str) -> list[int]:
    return [int(e["idx"]) for e in state.get("excerpts", []) if e.get("area", "").casefold() == name.casefold()][:2]


def do_check(state: State) -> State:
    n = theme_count(state["duration"])
    taken: set[str] = set()
    themes: list[dict[str, Any]] = []
    for t in state.get("draft") or []:
        seeds = [q for q in t["seed_questions"] if not PROTECTED_QUESTION.search(q)]
        if not seeds or PROTECTED_QUESTION.search(t["name"]):
            continue
        themes.append({"id": slug(t["name"], taken), "name": t["name"], "description": t.get("description", ""),
                       "why": t.get("why", ""), "weight": int(t.get("weight") or 3), "seed_questions": seeds[:3],
                       "resume_refs": _refs(state, t["name"])})
    status = "ready" if themes else "fallback"
    for topic in _topics(state):
        if len(themes) >= n:
            break
        if topic.casefold() in {t["name"].casefold() for t in themes}:
            continue
        themes.append({"id": slug(topic, taken), "name": topic, "description": "", "why": "Focus area",
                       "weight": 3, "seed_questions": [s.format(t=topic) for s in GENERIC_SEEDS],
                       "resume_refs": _refs(state, topic)})
    return {"themes": themes[:n], "status": status}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("clean_context", do_clean_context)
    g.add_node("draft", do_draft)
    g.add_node("check", do_check)
    g.add_edge(START, "clean_context")
    g.add_edge("clean_context", "draft")
    g.add_edge("draft", "check")
    g.add_edge("check", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def plan(**inputs: Any) -> State:
    return await graph().ainvoke(inputs)


def model_label() -> str:
    primary, fallback = models_for("interview_plan")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"interview_plan@{PROMPT_VERSIONS['interview_plan']}"
