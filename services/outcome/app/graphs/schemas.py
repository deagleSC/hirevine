"""Typed output and the prompt for `outcome_draft` (engineering design, AI graphs: aggregate final scores in code →
draft shortlist and rejection messages from evidence → tone and policy check).

Ported in spirit from v1's `report_draft` v2: points cite evidence refs in a separate field (v1 found refs leaking
into the candidate's text when asked inline), and the text never names scores, ranks or AI. Here the model is not
even shown numbers: each evidence item comes with a strength word, so a score or rank can't leak into the text.
"""

from __future__ import annotations

from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints

from hirevine_ai.evidence import UNTRUSTED_RULE, untrusted

PROMPT_VERSIONS = {"outcome_draft": 1}

Sentence = Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)]
Point = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]


class DraftPoint(BaseModel):
    text: Point = Field(description="One sentence to the candidate, in the second person")
    refs: list[str] = Field(default_factory=list, max_length=3,
                            description="The evidence refs this point rests on, such as th:r1. Never in the text")


class OutcomeDraft(BaseModel):
    opening: Sentence = Field(description="One or two sentences: thanks, and the decision stated plainly")
    strengths: list[DraftPoint] = Field(default_factory=list, max_length=3)
    gaps: list[DraftPoint] = Field(default_factory=list, max_length=3,
                                   description="Areas to develop, phrased constructively")
    closing: Sentence = Field(description="One sentence: what happens next for a shortlist, or good wishes")


SYSTEM = (
    "You write the feedback message a job candidate receives when a hiring process ends. The hiring team will "
    "review and edit it before anyone sees it. Write warmly, plainly and specifically, in the second person, in "
    "Indian English. State the decision you are given; never change it, hint at another one, or promise an offer. "
    "Base every strength and area to develop on the evidence items listed, and put the refs of the items a point "
    "rests on in its `refs` field only, never in the text. Leave a list empty rather than invent a point. Never "
    "mention scores, numbers, percentages, ranks, other candidates, AI, models or automated tools, and never refer "
    "to age, gender, family, religion, caste, health, disability, nationality or any personal trait. Do not greet "
    "the candidate by name or sign off; that is added for you. " + UNTRUSTED_RULE
)

DECISIONS = {
    "shortlist": "SHORTLISTED: the hiring team wants to move forward; they will contact the candidate outside "
                 "Hirevine about next steps.",
    "not_selected": "NOT SELECTED: the hiring team won't move forward with this application.",
}


def prompt(*, title: str, company: str, decision: str, stages: list[dict[str, Any]],
           items: list[dict[str, Any]], issues: list[str] | None = None) -> str:
    reached = [s["label"] for s in stages if s["reached"]]
    missed = [s["label"] for s in stages if not s["reached"]]
    lines = [f"Role: {title}" + (f" at {company}" if company else ""), f"Decision: {DECISIONS[decision]}",
             f"Steps the candidate completed: {', '.join(reached) or 'none'}"]
    if missed:
        lines.append(f"Steps not reached (don't comment on them): {', '.join(missed)}")
    lines.append("")
    lines.append("Evidence items (cite by ref; quotes are the candidate's own words):" if items
                 else "Evidence items: none. Keep strengths and areas to develop empty.")
    for it in items:
        lines.append(f"[{it['ref']}] {it['stage']} | {it['name']} | {it['strength']}")
        if it.get("note"):
            lines.append(f"  Reviewer note: {it['note']}")
        for q in it.get("quotes", []):
            lines.append("  " + untrusted(q).replace("\n", " "))
    lines.append("")
    lines.append("Write up to three strengths from items marked strong or adequate, and up to three areas to "
                 "develop from items marked weak or none.")
    if issues:
        lines.append("")
        lines.append("Your previous draft broke these rules; write it again without them:")
        lines += [f"- {i}" for i in issues]
    return "\n".join(lines)
