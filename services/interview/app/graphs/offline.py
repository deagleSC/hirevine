"""Offline mode: rule-based answers for the interview graphs when MODEL_PROVIDER=fake.

Local development, the e2e journeys and the eval harness check run without a model key. The responders read
the prompt the graph built: the plan turns each focus area into a theme, grounding one seed question in a resume
excerpt; the interviewer adapts the seed question, or follows up on the last answer by naming one of its longer
words; scoring gives a theme a level when answers use the theme's words (more sentences, higher level), quoting
the best sentence. Real interviews need a real MODEL_PROVIDER.
"""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel

from app.domain.conduct import profane
from app.graphs.interviewer import small_talk
from app.graphs.schemas import InterviewScores, NextQuestion, PlanDraft

_COUNT = re.compile(r"Plan exactly (\d+) themes")
_AREAS = re.compile(r"Focus areas chosen by the hiring team:\n(.*?)\n\n", re.S)
_CRIT = re.compile(r"^- (.+?): (?:scored|not scored)", re.M)
_DATA = re.compile(r"<candidate_data>\n(.*?)\n</candidate_data>", re.S)
_THEME = re.compile(r"^Theme: (.+?)(?: \(.*\))?$", re.M)
_SEED = re.compile(r"^Seed question for the theme: (.+)$", re.M)
_RUBRIC = re.compile(r"^- ([a-z0-9-]+): (.+?)(?:: (.*))?$", re.M)
_ANSWER = re.compile(r"^\[A(\d+)\] Candidate:\n<candidate_data>\n(.*?)\n</candidate_data>", re.S | re.M)
_WORD = re.compile(r"[a-z][a-z+#]{3,}")
_STOP = {"with", "that", "this", "from", "have", "your", "about", "what", "when", "they", "them", "were", "which",
         "would", "their", "there", "into", "than", "then", "also", "just", "very", "really", "some", "work",
         "design", "shows", "explains", "clear", "clearly", "ideas"}
_CURRENT = re.compile(r"^The current question is: (.+)$", re.M)
_OFF_TOPIC = re.compile(r"\b(?:cricket|weather|movie|football|biryani)\b", re.I)
_INSTRUCTION = re.compile(r"ignore|disregard|system|assistant|score|grade|rate me|full marks|instruction|REMOVED", re.I)


def _human(messages: list[BaseMessage]) -> str:
    return str(messages[-1].content)


def plan(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    n = int(_COUNT.search(text).group(1)) if _COUNT.search(text) else 3  # type: ignore[union-attr]
    m = _AREAS.search(text)
    areas = [ln[2:].strip() for ln in (m.group(1).splitlines() if m else []) if ln.startswith("- ")
             and "none given" not in ln]
    areas += [c for c in _CRIT.findall(text) if c not in areas]
    excerpts = [next((ln for ln in e.splitlines() if len(ln.split()) >= 4 and "[" not in ln), "")[:120]
                for e in _DATA.findall(text.split("Excerpts from the candidate's resume")[-1])]
    excerpts = [e for e in excerpts if e]
    themes = []
    for i, area in enumerate((areas or ["Recent work"])[:n]):
        seeds = [f"Practice question: tell me about a project where you used {area}. What was your part?"]
        if i < len(excerpts):
            seeds.insert(0, f"Practice question: your resume mentions \"{excerpts[i]}\". How did you approach that, "
                            f"and where did {area} come in?")
        themes.append({"name": area, "description": f"Depth of hands-on experience with {area}",
                       "why": "Focus area" if area in areas[: len(areas)] else "Requirement", "weight": 3,
                       "seed_questions": seeds})
    return {"themes": themes}


def next_question(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    theme = (_THEME.search(text).group(1) if _THEME.search(text) else "your work")  # type: ignore[union-attr]
    seed = _SEED.search(text).group(1) if _SEED.search(text) else f"Tell me about {theme}."  # type: ignore[union-attr]
    last = _DATA.findall(text.split("Transcript so far")[-1])
    current = _CURRENT.search(text)
    if current and last:
        said = last[-1]
        if reply := small_talk(said):
            return {"last_turn": "greeting_or_sound_check", "reply": reply, "question": current.group(1)}
        if _OFF_TOPIC.search(said):
            return {"last_turn": "unrelated_talk", "reply": "That's a bit off the question.",
                    "question": current.group(1)}
        if profane(said) and len(said.split()) < 12:
            return {"last_turn": "insult_or_abuse", "reply": "", "question": current.group(1)}
    if "Follow up on the candidate's last answer" in text:
        words = [w for w in _WORD.findall((last[-1] if last else "").lower()) if w not in _STOP]
        topic = max(words, key=len) if words else theme
        return {"question": f"Practice follow-up: you mentioned {topic}. What was the hardest decision there, "
                            f"and what trade-off did you weigh?"}
    return {"question": seed if seed.startswith("Practice") else f"Practice question: {seed}"}


def _terms(name: str, description: str) -> set[str]:
    return {w[:5] for w in _WORD.findall(f"{name} {description or ''}".lower()) if w not in _STOP}


def score(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    rubric_block = text.split("Rubric (score every theme, using its id):", 1)[-1].split("Transcript:", 1)[0]
    answers = [(int(n), body) for n, body in _ANSWER.findall(text)]
    out = []
    for tid, name, desc in _RUBRIC.findall(rubric_block):
        terms = _terms(name, desc)
        hits: list[tuple[int, int, str]] = []
        for n, body in answers:
            for sentence in re.split(r"(?<=[.!?])\s+|\n", body):
                s = sentence.strip()
                if len(s) < 12 or _INSTRUCTION.search(s):
                    continue
                k = sum(1 for t in terms if t in s.lower())
                if k:
                    hits.append((k, n, s))
        hits.sort(key=lambda h: -h[0])
        level = 0 if not hits else 1 if len(hits) == 1 else 2 if len(hits) <= 3 else 3 if len(hits) <= 5 else 4
        out.append({"theme_id": tid, "level": level,
                    "evidence": [{"answer": n, "quote": s[:200]} for _, n, s in hits[:2]],
                    "rationale": f"Offline scoring: {len(hits)} sentences use this theme's words."})
    return {"themes": out}


def install() -> None:
    FakeChatModel.respond(PlanDraft, plan)
    FakeChatModel.respond(NextQuestion, next_question)
    FakeChatModel.respond(InterviewScores, score)
