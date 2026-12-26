"""resume_analysis: one candidate's resume against one listing's criteria.

    redact → scan → chunk → profile → score → verify (→ score the failed criteria once more) → report → END

Every step after `redact` sees only the redacted lines. The model scores each criterion 0 to 4 with a quote;
`verify` keeps a quote only if it is really in the redacted resume and not on a line the injection scan
flagged (ADR 0003). A criterion without a verified quote scores 0 and is flagged. The match score is the
weighted average of the criterion scores, 0 to 100. Missing must-haves are flagged for the manager and
never reject anyone.

The graph is pure: no database, no network beyond the model. The screening service loads its inputs and
stores its output (app/domain/analysis.py).
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from pydantic import BaseModel

from hirevine_ai import injection
from hirevine_ai.cache import cached
from hirevine_ai.chunk import chunk_lines
from hirevine_ai.evidence import locate
from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured
from hirevine_ai.redact import redact

from app.graphs.schemas import (
    PROFILE_SYSTEM,
    PROMPT_VERSIONS,
    S_MAX,
    SCORE_SYSTEM,
    ResumeProfile,
    ResumeScores,
    profile_prompt,
    score_prompt,
)

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

EDUCATION = re.compile(r"\b(?:degree|education|bachelor|master|phd|b\.?tech|m\.?tech|mba|graduate|diploma)\b",
                       re.IGNORECASE)
_WORD = re.compile(r"[a-z]+")
_STOPWORDS = frozenset(["the", "and", "of", "to", "in", "for", "with", "a", "on", "at", "by", "as", "is", "was",
                        "were", "an", "from", "our", "my", "i", "we"])


class State(TypedDict, total=False):
    # Input
    lines: list[str]
    hidden_text: list[str]
    criteria: list[dict[str, Any]]  # {id, name, weight, must_have}
    known_names: list[str]
    # Work
    redacted: list[str]
    redaction_counts: dict[str, int]
    injection_flags: list[dict[str, Any]]
    language: str
    chunks: list[dict[str, Any]]
    profile: dict[str, Any] | None
    draft: dict[str, dict[str, Any]]
    claimed: int
    first_try_valid: int
    # Output
    evidence: list[dict[str, Any]]
    score: float
    flags: list[str]
    summary: str


def language(lines: list[str]) -> str:
    """'en', or 'other' for text that doesn't read as English (analysed as is, with lower confidence)."""
    text = " ".join(lines)
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return "en"
    non_latin = sum(1 for ch in letters if ord(ch) > 0x24F) / len(letters)
    words = _WORD.findall(text.lower())
    stop = sum(1 for w in words if w in _STOPWORDS) / max(1, len(words))
    return "other" if non_latin > 0.3 or (len(words) > 80 and stop < 0.02) else "en"


def match_percent(points: dict[str, int], criteria: list[dict[str, Any]]) -> float:
    total = sum(int(c.get("weight", 3)) for c in criteria)
    if not total:
        return 0.0
    return round(100 * sum(int(c.get("weight", 3)) * points.get(c["id"], 0) for c in criteria) / (S_MAX * total), 1)


# ---- nodes ---------------------------------------------------------------------------------------


def do_redact(state: State) -> State:
    keep_education = any(EDUCATION.search(c["name"]) for c in state["criteria"])
    red = redact(state["lines"], keep_education=keep_education, known_names=state.get("known_names") or [])
    return {"redacted": red.lines, "redaction_counts": red.counts}


def do_scan(state: State) -> State:
    flags = injection.scan(state["redacted"], state.get("hidden_text") or [])
    return {"injection_flags": [dict(f) for f in flags], "language": language(state["redacted"])}


def do_chunk(state: State) -> State:
    return {"chunks": [{"idx": c.index, "text": c.text, "start_line": c.start_line, "end_line": c.end_line}
                       for c in chunk_lines(state["redacted"])]}


async def _typed[T: BaseModel](task: str, schema: type[T], messages: list[Any]) -> T:
    """A model call through the cache: the same redacted resume and criteria aren't paid for twice."""
    return await cached(None, task, schema, messages, lambda: structured(task, schema).ainvoke(messages))


async def do_profile(state: State) -> State:
    out: ResumeProfile = await _typed("resume_profile", ResumeProfile,
                                      [system(PROFILE_SYSTEM), human(profile_prompt(state["redacted"]))])
    return {"profile": out.model_dump()}


def _by_id(out: ResumeScores, criteria: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    known = {c["id"] for c in criteria}
    got: dict[str, dict[str, Any]] = {}
    for s in out.scores:
        if s.criterion_id in known and s.criterion_id not in got:
            got[s.criterion_id] = s.model_dump()
    return got


async def do_score(state: State) -> State:
    out: ResumeScores = await _typed("resume_score", ResumeScores, [
        system(SCORE_SYSTEM), human(score_prompt(state["criteria"], state["redacted"]))])
    draft = _by_id(out, state["criteria"])
    claimed = [s for s in draft.values() if s["score"] > 0]
    valid = sum(1 for s in claimed if locate(s["quote"], state["redacted"]) is not None)
    return {"draft": draft, "claimed": len(claimed), "first_try_valid": valid}


def _failed(state: State) -> list[tuple[str, str]]:
    return [(cid, s["quote"][:200]) for cid, s in state["draft"].items()
            if s["score"] > 0 and locate(s["quote"], state["redacted"]) is None]


async def do_retry(state: State) -> State:
    """One more call for the criteria whose quotes weren't found, telling the model which quotes failed."""
    failed = _failed(state)
    wanted = {cid for cid, _ in failed}
    criteria = [c for c in state["criteria"] if c["id"] in wanted]
    out: ResumeScores = await structured("resume_score", ResumeScores).ainvoke(
        [system(SCORE_SYSTEM), human(score_prompt(criteria, state["redacted"], failed))])
    draft = dict(state["draft"])
    for cid, again in _by_id(out, criteria).items():
        draft[cid] = again
    return {"draft": draft}


def after_score(state: State) -> str:
    return "retry" if _failed(state) else "verify"


def do_verify(state: State) -> State:
    lines = state["redacted"]
    flagged = {int(f["line_no"]) for f in state["injection_flags"] if f.get("line_no")}
    evidence: list[dict[str, Any]] = []
    flags: set[str] = set()
    for c in state["criteria"]:
        s = state["draft"].get(c["id"])
        line_no = locate(s["quote"], lines) if s and s["quote"] else None
        if line_no is not None and line_no in flagged and s and s["score"] > 0:
            flags.add("flagged_quote")  # a quote from an injected or keyword-stuffed line is not evidence
            line_no = None
        verified = line_no is not None
        value = s["score"] if s and (verified or s["score"] == 0) else 0
        if s and s["score"] > 0 and not verified:
            flags.add("no_evidence")
        evidence.append({
            "criterion_id": c["id"], "name": c["name"], "weight": int(c.get("weight", 3)),
            "must_have": bool(c.get("must_have")), "score": value,
            "rationale": s["rationale"] if s else "Not assessed by the model.",
            "quote": s["quote"] if s and verified else "", "line_no": line_no, "verified": verified})
    points = {e["criterion_id"]: e["score"] for e in evidence}
    if any(c.get("must_have") and points.get(c["id"], 0) == 0 for c in state["criteria"]):
        flags.add("missing_must_have")
    if state["injection_flags"]:
        flags.add("possible_injection")
    if state.get("language") == "other":
        flags.add("lower_confidence_language")
    return {"evidence": evidence, "score": match_percent(points, state["criteria"]), "flags": sorted(flags)}


def do_report(state: State) -> State:
    """A short plain-language report, written in code from the verified evidence."""
    ev = state["evidence"]
    strong = [e["name"] for e in ev if e["score"] >= 3]
    gaps = [e["name"] for e in ev if e["score"] == 0]
    parts = [f"Match {state['score']:g} of 100."]
    if strong:
        parts.append(f"Strong evidence for {', '.join(strong)}.")
    if gaps:
        parts.append(f"No evidence for {', '.join(gaps)}.")
    profile = state.get("profile") or {}
    if profile.get("summary"):
        parts.append(str(profile["summary"]))
    return {"summary": " ".join(parts)}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("redact", do_redact)
    g.add_node("scan", do_scan)
    g.add_node("chunk", do_chunk)
    g.add_node("profile", do_profile)
    g.add_node("score", do_score)
    g.add_node("retry", do_retry)
    g.add_node("verify", do_verify)
    g.add_node("report", do_report)
    g.add_edge(START, "redact")
    g.add_edge("redact", "scan")
    g.add_edge("scan", "chunk")
    g.add_edge("chunk", "profile")
    g.add_edge("profile", "score")
    g.add_conditional_edges("score", after_score, {"retry": "retry", "verify": "verify"})
    g.add_edge("retry", "verify")
    g.add_edge("verify", "report")
    g.add_edge("report", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def analyse(lines: list[str], criteria: list[dict[str, Any]], *, hidden_text: list[str] | None = None,
                  known_names: list[str] | None = None) -> State:
    return await graph().ainvoke({"lines": lines, "criteria": criteria, "hidden_text": hidden_text or [],
                                "known_names": known_names or []})


def model_label() -> str:
    primary, fallback = models_for("resume_score")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return ",".join(f"{k}@{v}" for k, v in PROMPT_VERSIONS.items())
