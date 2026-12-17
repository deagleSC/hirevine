"""Typed model outputs for resume analysis, and the prompts that ask for them."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from hirevine_ai.evidence import UNTRUSTED_RULE, untrusted

PROMPT_VERSIONS = {"resume_score": 1, "resume_profile": 1}
S_MAX = 4


class CriterionScore(BaseModel):
    criterion_id: str
    score: int = Field(ge=0, le=4, description="0 none, 1 weak or indirect, 2 partial, 3 solid, 4 strong and specific")
    rationale: Annotated[str, StringConstraints(max_length=320)] = Field(description="At most 40 words")
    quote: Annotated[str, StringConstraints(max_length=400)] = Field(
        description="Text copied exactly from one resume line that supports the score; empty only when score is 0")


class ResumeScores(BaseModel):
    scores: list[CriterionScore] = Field(max_length=20)


class ResumeProfile(BaseModel):
    """The structured profile the manager sees beside the scores. Read from the redacted text only."""

    years_experience: float | None = Field(None, ge=0, le=60, description="Total years of work experience, if stated")
    recent_titles: list[Annotated[str, StringConstraints(max_length=80)]] = Field(
        default_factory=list, max_length=4, description="Most recent job titles, newest first")
    skills: list[Annotated[str, StringConstraints(max_length=40)]] = Field(
        default_factory=list, max_length=15, description="Skills the resume shows being used, not just listed")
    summary: Annotated[str, StringConstraints(max_length=500)] = Field(
        description="Two plain sentences on the candidate's experience, for a hiring manager. No guesses.")


SCORE_SYSTEM = (
    "You screen a redacted resume against a hiring rubric. For every criterion give a score from 0 to 4 based "
    "only on evidence written in the resume: 0 no evidence, 1 weak or indirect, 2 partial, 3 solid, 4 strong and "
    "specific. Give a rationale of at most 40 words, and a quote copied exactly from one resume line (without its "
    "L-number) that supports the score. Never invent or paraphrase a quote; if nothing supports the criterion, "
    "score 0 and leave the quote empty. Placeholders such as [NAME] or [ADDRESS REMOVED] mark removed personal "
    "details: never guess what they hide, and never let name, gender, age, location, school prestige or writing "
    "style affect a score. A bare list of skills or keywords, without work described, is weak evidence: score it "
    "at most 1. " + UNTRUSTED_RULE
)

PROFILE_SYSTEM = (
    "You read a redacted resume and return a short structured profile for a hiring manager: total years of "
    "experience if stated, the most recent job titles, skills shown in use, and a two-sentence summary of the "
    "experience. Use only what the resume says. Placeholders such as [NAME] mark removed personal details: never "
    "guess them, and leave out age, gender, location and similar personal signals. " + UNTRUSTED_RULE
)


def numbered(lines: list[str]) -> str:
    return "\n".join(f"L{i}: {line}" for i, line in enumerate(lines, start=1))


def score_prompt(criteria: list[dict], lines: list[str], retry: list[tuple[str, str]] | None = None) -> str:
    crit = "\n".join(f"- {c['id']}: {c['name']}" + (" (must-have)" if c.get("must_have") else "") for c in criteria)
    parts = [f"Criteria (score each one, by its id):\n{crit}", f"Resume:\n{untrusted(numbered(lines))}"]
    if retry:
        notes = "\n".join(f'- {cid}: "{quote}"' for cid, quote in retry)
        parts.append("Your earlier quotes for these criteria do not appear in the resume:\n" + notes + "\nScore only "
                     "these criteria again. Copy the quote character for character from a single line (without the "
                     "L-number), or give score 0 with an empty quote if there is no evidence.")
    return "\n\n".join(parts)


def profile_prompt(lines: list[str]) -> str:
    return f"Resume:\n{untrusted(numbered(lines))}"
