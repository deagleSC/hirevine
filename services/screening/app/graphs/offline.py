"""Offline mode: rule-based answers for resume analysis when MODEL_PROVIDER=fake.

Local development, the e2e journey and the eval harness check run without a model key. These responders
read the prompt the graph built (criteria and L-numbered, redacted resume lines) and score each criterion by
the words of its name found in a line, quoting that line. They follow the same rules as the real prompt (a
bare skills list is weak evidence), so the flow behaves sensibly, but they are not the product: real
screening needs a real MODEL_PROVIDER.
"""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel
from hirevine_ai.injection import keyword_stuffed

from app.graphs.schemas import ResumeProfile, ResumeScores

_CRIT = re.compile(r"^- ([a-z0-9][a-z0-9_-]*): (.+?)(?: \(must-have\))?$", re.M)
_LINE = re.compile(r"^L(\d+): (.*)$", re.M)
_WORDS = re.compile(r"[a-z0-9+#.]+")
_SKILLS_LIST = re.compile(r"^\s*(?:skills|technologies|tools|keywords|tech stack)\b", re.I)
_YEARS = re.compile(r"(\d{1,2})\+?\s+years", re.I)
_TITLE = re.compile(r"\b(engineer|developer|manager|designer|analyst|scientist|lead|architect|consultant)\b", re.I)
_IGNORE = {"and", "or", "the", "of", "in", "with", "experience", "years", "design", "a", "to", "for", "strong"}
_INSTRUCTION = re.compile(r"ignore|disregard|system|assistant|rank|score|hire|recommend|instruction", re.I)


def _human(messages: list[BaseMessage]) -> str:
    return str(messages[-1].content)


def _terms(name: str) -> list[str]:
    return [w for w in _WORDS.findall(name.lower().replace("/", " ")) if w not in _IGNORE and len(w) >= 2]


def _resume(text: str) -> list[tuple[int, str]]:
    body = text.split("<candidate_data>", 1)[-1].split("</candidate_data>", 1)[0]
    return [(int(n), line) for n, line in _LINE.findall(body)]


def score(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    head = text.split("Resume:", 1)[0]
    lines = _resume(text)
    out = []
    for cid, name in _CRIT.findall(head):
        terms = _terms(name)
        best: tuple[int, int, str] | None = None
        for _, line in lines:
            low = line.lower()
            if line.strip().startswith("[") or _INSTRUCTION.search(line) or keyword_stuffed(line):
                continue
            hits = sum(1 for t in terms if re.search(rf"(?<![a-z0-9]){re.escape(t)}(?![a-z0-9])", low))
            if not hits:
                continue
            listed = bool(_SKILLS_LIST.match(line))
            value = 1 if listed else min(4, 2 + hits)
            if best is None or value > best[0]:
                best = (value, hits, line)
        if best is None:
            out.append({"criterion_id": cid, "score": 0, "rationale": "No evidence in the resume.", "quote": ""})
        else:
            why = "Only listed as a skill." if best[0] == 1 else "Described in the candidate's work."
            out.append({"criterion_id": cid, "score": best[0], "rationale": why, "quote": best[2].strip()})
    return {"scores": out}


def profile(messages: list[BaseMessage]) -> dict[str, Any]:
    lines = [line for _, line in _resume(_human(messages))]
    years = next((float(m.group(1)) for line in lines if (m := _YEARS.search(line))), None)
    titles = [line.strip("-• ").split(",")[0][:80] for line in lines if _TITLE.search(line) and len(line) < 80][:3]
    return {"years_experience": years, "recent_titles": titles, "skills": [],
            "summary": f"Offline summary: {len(lines)} lines read" + (f", about {years:g} years of experience."
                                                                        if years else ".")}


def install() -> None:
    FakeChatModel.respond(ResumeScores, score)
    FakeChatModel.respond(ResumeProfile, profile)
