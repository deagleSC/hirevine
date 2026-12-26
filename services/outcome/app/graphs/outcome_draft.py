"""outcome_draft: one candidate's decision message, drafted from the evidence of the steps they completed.

    draft → check → (draft again once with the problems) → render → END

`draft` asks for an opening, strengths, areas to develop and a closing, each point citing evidence refs. `check`
drops refs that don't exist and points left without one (every strength and gap must rest on evidence), then
applies the tone and policy rules in code: no scores, numbers, ranks or other candidates, no mention of AI, no
protected traits, wording that matches the decision, no promised offer. A draft that still breaks a rule after one
more try is replaced by the neutral template, flagged for the hiring team. `render` adds the greeting and sign-off
in code, so the candidate's name never reaches the model.

The graph is pure: no database and no network beyond the model.
"""

from __future__ import annotations

import logging
import re
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured
from hirevine_pipeline.policy import scan as policy_scan

from app.graphs.schemas import PROMPT_VERSIONS, SYSTEM, OutcomeDraft, prompt

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

MAX_BODY_CHARS = 2000
MIN_SENTENCE_WORDS = 3  # "We wish you well." passes; a stray "final" from the model doesn't

RULES: list[tuple[str, re.Pattern[str]]] = [
    ("mentions a rank, percentile or other candidates", re.compile(
        r"\b(?:rank(?:ed|ing|s)?|percentile|top \d+|other (?:candidates|applicants)|(?:compared|relative) (?:to|with)"
        r"|than (?:other|most) (?:candidates|applicants)|candidate pool|shortlist of \d+)\b", re.I)),
    ("mentions a score or number", re.compile(
        r"\b\d+(?:\.\d+)?\s*(?:%|percent|per cent|/\s*\d+|out of|of 100|points?|marks?|stars?)|\bscor(?:e|ed|es|ing)\b",
        re.I)),
    # The step is called "AI interview", and AI can be the job itself: only the AI judging the candidate is out.
    ("says AI or an automated tool judged them", re.compile(
        r"\b(?:our|an|the) AI\b(?! interview)|\bAI (?:reviewer|system|tool|model|scor\w*|grad\w*|assess\w*|review\w*)"
        r"|artificial intelligence (?:system|tool)|language model|automated (?:system|tool|screening|review|scoring"
        r"|grading|assessment)", re.I)),
]
PROTECTED = re.compile(
    r"\b(?:your age|years old|gender|marital|married|pregnan\w*|religio\w*|caste|ethnic\w*|disabilit\w*|"
    r"your health|nationality|mother tongue|your accent|your family)\b", re.I)
WRONG_FOR = {
    "not_selected": ("reads as if they were shortlisted", re.compile(
        r"\b(?:congratulations|pleased to (?:tell|inform|let)|you(?:'ve| have) been shortlisted|move forward with you"
        r"|moving forward with you|next round)\b", re.I)),
    "shortlist": ("reads as a rejection", re.compile(
        r"\b(?:unfortunately|regret|not (?:be )?(?:moving|move) forward|not been selected|not selected|rejected"
        r"|unsuccessful)\b", re.I)),
}
PROMISE = re.compile(r"\b(?:job offer|offer letter|we will offer|you(?:'re| are) hired|you got the job)\b", re.I)


class State(TypedDict, total=False):
    title: str
    company: str
    decision: str
    first_name: str
    stages: list[dict[str, Any]]  # {label, reached}
    items: list[dict[str, Any]]  # {ref, stage, name, strength, note, quotes}
    draft: dict[str, Any] | None
    issues: list[str]
    attempts: int
    body: str
    status: str  # drafted | template
    citations: list[dict[str, Any]]
    flags: list[str]


def text_of(d: dict[str, Any]) -> str:
    parts = [d.get("opening", "")] + [p["text"] for p in d.get("strengths", [])] + \
            [p["text"] for p in d.get("gaps", [])] + [d.get("closing", "")]
    return "\n".join(p for p in parts if p)


def issues_of(d: dict[str, Any], decision: str) -> list[str]:
    text = text_of(d)
    found = [why for why, rx in RULES if rx.search(text)]
    if PROTECTED.search(text) or policy_scan("feedback", text):
        found.append("refers to a personal or protected trait")
    why, rx = WRONG_FOR[decision]
    if rx.search(text):
        found.append(f"{why}, but the decision is {decision.replace('_', ' ')}")
    if PROMISE.search(text):
        found.append("promises an offer")
    if re.search(r"\b(?:rs|th|oa|ai):[\w-]+", text, re.I):
        found.append("puts evidence refs in the text")
    if not d.get("opening"):
        found.append("has no opening")
    if any(d.get(k) and len(d[k].split()) < MIN_SENTENCE_WORDS for k in ("opening", "closing")):
        found.append("has an opening or closing that isn't a sentence")
    return found


def clean(out: OutcomeDraft, items: list[dict[str, Any]]) -> dict[str, Any]:
    """Drop refs that don't exist, and points left with none: feedback rests only on evidence."""
    known = {it["ref"] for it in items}

    def points(ps: list[Any]) -> list[dict[str, Any]]:
        kept = []
        for p in ps:
            refs = [r for r in dict.fromkeys(p.refs) if r in known]
            if refs:
                kept.append({"text": p.text, "refs": refs})
        return kept

    return {"opening": out.opening, "strengths": points(out.strengths), "gaps": points(out.gaps),
            "closing": out.closing}


async def do_draft(state: State) -> State:
    attempts = state.get("attempts", 0) + 1
    try:
        out: OutcomeDraft = await structured("outcome_draft", OutcomeDraft).ainvoke([
            system(SYSTEM),
            human(prompt(title=state["title"], company=state["company"], decision=state["decision"],
                                stages=state["stages"], items=state["items"], issues=state.get("issues") or None))])
    except Exception as e:
        log.warning("outcome_draft call failed (%s: %.120s)", type(e).__name__, e)
        return {"draft": None, "attempts": attempts, "issues": ["the model call failed"]}
    return {"draft": clean(out, state["items"]), "attempts": attempts}


def do_check(state: State) -> State:
    d = state.get("draft")
    if d is None:
        return {"issues": state.get("issues") or ["the model call failed"]}
    return {"issues": issues_of(d, state["decision"])}


def after_check(state: State) -> str:
    if not state.get("issues"):
        return "render"
    return "draft" if state.get("attempts", 0) < 2 and state.get("draft") is not None else "render"


def greeting(first_name: str) -> str:
    return f"Hi {first_name}," if first_name else "Hello,"


def signoff(company: str) -> str:
    return f"The hiring team at {company}" if company else "The hiring team"


def template(*, decision: str, title: str, company: str, first_name: str) -> str:
    """The neutral message: used when a draft can't be written or keeps breaking a rule, and for anyone the hiring
    team wants to send only the decision to."""
    at = f" at {company}" if company else ""
    if decision == "shortlist":
        middle = (f"Thank you for applying for {title}{at}. We're glad to tell you that you've been shortlisted. "
                  "The hiring team will contact you about the next steps.")
    else:
        middle = (f"Thank you for the time you gave to your application for {title}{at}. After reviewing every "
                  "application, we won't be moving forward with yours this time. We appreciate your interest and "
                  "wish you well in your search.")
    return f"{greeting(first_name)}\n\n{middle}\n\n{signoff(company)}"


def render_body(d: dict[str, Any], *, first_name: str, company: str) -> str:
    parts = [greeting(first_name), d["opening"]]
    if d["strengths"]:
        parts.append("What stood out:\n" + "\n".join(f"- {p['text']}" for p in d["strengths"]))
    if d["gaps"]:
        parts.append("Where you could grow:\n" + "\n".join(f"- {p['text']}" for p in d["gaps"]))
    if d.get("closing"):
        parts.append(d["closing"])
    parts.append(signoff(company))
    return "\n\n".join(parts)[:MAX_BODY_CHARS]


def do_render(state: State) -> State:
    d = state.get("draft")
    if d is None or state.get("issues"):
        flags = ["template_used"] + [f"draft_{i}" for i in (state.get("issues") or [])]
        return {"status": "template", "citations": [], "flags": flags,
                "body": template(decision=state["decision"], title=state["title"], company=state["company"],
                                 first_name=state.get("first_name", ""))}
    by_ref = {it["ref"]: it for it in state["items"]}
    citations = [{"ref": r, "node_type": by_ref[r]["node_type"], "name": by_ref[r]["name"], "used_in": kind,
                  "point": p["text"]}
                 for kind in ("strengths", "gaps") for p in d[kind] for r in p["refs"]]
    flags = [] if d["strengths"] or d["gaps"] else ["no_cited_points"]
    return {"status": "drafted", "citations": citations, "flags": flags,
            "body": render_body(d, first_name=state.get("first_name", ""), company=state["company"])}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("draft", do_draft)
    g.add_node("check", do_check)
    g.add_node("render", do_render)
    g.add_edge(START, "draft")
    g.add_edge("draft", "check")
    g.add_conditional_edges("check", after_check, {"draft": "draft", "render": "render"})
    g.add_edge("render", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def draft(*, title: str, company: str, decision: str, first_name: str, stages: list[dict[str, Any]],
                items: list[dict[str, Any]]) -> State:
    return await graph().ainvoke({"title": title, "company": company, "decision": decision, "first_name": first_name,
                                "stages": stages, "items": items})


def model_label() -> str:
    primary, fallback = models_for("outcome_draft")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"outcome_draft@{PROMPT_VERSIONS['outcome_draft']}"
