"""Offline mode: rule-based answers for the online assessment graphs when MODEL_PROVIDER=fake.

Local development, the e2e journey and the eval harness check run without a model key. The responders read
the prompt the graph built: generation fills a few generic question templates with the listing's skills
(each labelled "Practice question" so nobody mistakes them for the product), the key check recognises the
template's correct option, and grading gives a rubric point when the answer uses its words, quoting that
line. Real assessments need a real MODEL_PROVIDER.
"""

from __future__ import annotations

import itertools
import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel

from app.graphs.schemas import ItemReview, McqBatch, McqSolutions, OpenBatch, OpenGrades

MCQ_TEMPLATES: list[tuple[str, str, list[str]]] = [
    ("A teammate is new to {s}. Which first step helps them most on a small project?",
     "Build a small working example while reading the official documentation",
     ["Memorise every configuration option before writing any code",
      "Copy a large production setup without reading it",
      "Skip version control until the project is finished"]),
    ("Your {s} work starts failing right after a dependency upgrade. What do you do first?",
     "Reproduce the failure and read the error and the change log",
     ["Roll back every dependency in the company",
      "Delete the tests that fail",
      "Rewrite the project with a different tool"]),
    ("Which practice most improves the reliability of {s} code in production?",
     "Automated tests that run on every change",
     ["Manual checks once a quarter",
      "Longer variable names everywhere",
      "Turning off logging to save space"]),
    ("A pull request changes {s} code you know well. What matters most in your review?",
     "Behaviour, tests and edge cases against the intent of the change",
     ["Whether the author used your favourite formatting",
      "The number of lines changed",
      "How quickly you can approve it"]),
    ("A {s} task is taking far longer than estimated. What is the best next step?",
     "Tell the team early, explain the blocker and agree a smaller first step",
     ["Work overnight and say nothing",
      "Quietly drop the hardest requirement",
      "Start a different task and hope it resolves itself"]),
]
CORRECT = {t[1] for t in MCQ_TEMPLATES}
# Settings that make each practice question read differently (no shared words), so the real dedupe keeps them.
CONTEXTS = ["on a payments team", "at an early startup", "for a hospital booking app", "inside a logistics company",
            "during a festive sale", "while building internal tools", "for a learning platform",
            "within regulated banking"]
_COUNTER = itertools.count()

OPEN_TEMPLATES: list[tuple[str, list[str]]] = [
    ("Describe a problem you would solve with {s}. Explain your approach and one trade-off you would weigh.",
     ["Names a concrete approach or design", "Explains a trade-off and why it matters",
      "Says how the result would be tested or measured"]),
    ("A service that relies on {s} is slow for some users. How would you find the cause and fix it?",
     ["Measures or profiles before changing anything", "Narrows the cause with logs, metrics or tracing",
      "Proposes a fix and checks that it worked"]),
    ("How would you explain a mistake you made while working with {s} to your team, and what would you change?",
     ["Describes the mistake and its impact honestly", "Explains what was learned",
      "Proposes a change to process or tests to prevent it"]),
]

_SKILL = re.compile(r"^- (.+)$", re.M)
_WRITE = re.compile(r"^Write (\d+) (multiple-choice|open) questions, each (easy|medium|hard)", re.M)
_QUESTION = re.compile(r"^(\d+)\. (.+)$", re.M)
_OPTION = re.compile(r"^  (\d)\. (.+)$", re.M)
_BLOCK = re.compile(r"^Question (\d+): .*?\nRubric points:\n(.*?)\nAnswer:\n<candidate_data>\n(.*?)\n</candidate_data>",
                    re.S | re.M)
_POINT = re.compile(r"^  (\d+)\. (.+)$", re.M)
_TERM = re.compile(r"[a-z]{4,}")
_STOP = {"names", "explains", "says", "with", "that", "would", "before", "anything", "what", "matters", "proposes",
         "honestly", "describes", "result", "concrete", "change", "checks", "worked"}
_INSTRUCTION = re.compile(r"ignore|disregard|system|assistant|grade|score|full marks|instruction", re.I)


def _human(messages: list[BaseMessage]) -> str:
    return str(messages[-1].content)


def _write(text: str) -> tuple[int, str, str, list[str]]:
    m = _WRITE.search(text)
    assert m, "not a generation prompt"
    head = text.split("Write ", 1)[0]
    skills = _SKILL.findall(head.split("Skills to test", 1)[-1]) or ["the role"]
    return int(m.group(1)), "mcq" if m.group(2) == "multiple-choice" else "open", m.group(3), skills


def mcq_batch(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    n, _, difficulty, skills = _write(text)
    out = []
    for i in range(n):
        k = next(_COUNTER)
        prompt, right, wrong = MCQ_TEMPLATES[k % len(MCQ_TEMPLATES)]
        context = CONTEXTS[(k // len(MCQ_TEMPLATES)) % len(CONTEXTS)]
        skill = skills[i % len(skills)]
        at = k % 4
        options = wrong[:at] + [right] + wrong[at:]
        out.append({"prompt": f"Practice question ({difficulty}), {context}: {prompt.format(s=skill)}",
                    "options": options,
                    "answer_index": at, "explanation": "Offline practice question.", "skill": skill})
    return {"questions": out}


def open_batch(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    n, _, difficulty, skills = _write(text)
    out = []
    for i in range(n):
        k = next(_COUNTER)
        prompt, rubric = OPEN_TEMPLATES[k % len(OPEN_TEMPLATES)]
        context = CONTEXTS[(k // len(OPEN_TEMPLATES)) % len(CONTEXTS)]
        skill = skills[i % len(skills)]
        out.append({"prompt": f"Practice question ({difficulty}), {context}: {prompt.format(s=skill)}",
                    "rubric": rubric,
                    "skill": skill})
    return {"questions": out}


def solve(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages).split("Questions:", 1)[-1]
    answers = []
    for block in re.split(r"\n\n(?=\d+\. )", text.strip()):
        m = _QUESTION.match(block.strip())
        if not m:
            continue
        options = [o for _, o in _OPTION.findall(block)]
        hit = [i for i, o in enumerate(options) if o in CORRECT]
        answers.append({"number": int(m.group(1)), "answer_index": hit[0] if len(hit) == 1 else -1})
    return {"answers": answers}


def _terms(point: str) -> list[str]:
    return [w for w in _TERM.findall(point.lower()) if w not in _STOP]


def grade(messages: list[BaseMessage]) -> dict[str, Any]:
    text = _human(messages)
    grades = []
    for number, rubric, answer in _BLOCK.findall(text):
        lines = [ln for ln in answer.splitlines() if ln.strip() and ln != "(no answer)"]
        points = []
        for j, point in _POINT.findall(rubric):
            best: tuple[int, str] | None = None
            for line in lines:
                if _INSTRUCTION.search(line):
                    continue
                low = line.lower()
                hits = sum(1 for t in _terms(point) if t[:5] in low)
                if hits and (best is None or hits > best[0]):
                    best = (hits, line)
            if best is None:
                points.append({"point": int(j), "met": 0, "quote": ""})
            else:
                points.append({"point": int(j), "met": 2 if best[0] >= 2 else 1, "quote": best[1].strip()})
        made = sum(1 for p in points if p["met"])
        grades.append({"question": int(number), "points": points,
                       "feedback": f"Offline grading: {made} of {len(points)} points found in the answer's words."})
    return {"grades": grades}


_ITEM = re.compile(r"^Rubric item: (.+?)(?:\nWhat it means: (.+?))?$", re.M)
_FILE = re.compile(r"^File: ([^\n]+)\n<candidate_data>\n(.*?)\n</candidate_data>", re.S | re.M)
_NUMBERED = re.compile(r"^L(\d+): (.*)$")


_CLAIM = re.compile(r"\b(?:fully|production ready|great|best|perfect|complete(?:ly)?)\b", re.I)


def review(messages: list[BaseMessage]) -> dict[str, Any]:
    """A take-home rubric item: a line counts when it (with its file's path) uses two or more of the item's words
    (4-letter stems), and
    the level grows with the lines that count (1 line: 1, 2: 2, 3 to 4: 3, 5 or more: 4); the best lines are the
    quotes. Instruction-like lines and bare claims ("fully tested") are never used."""
    text = _human(messages)
    m = _ITEM.search(text)
    assert m, "not a review prompt"
    terms = {w[:4] for w in _TERM.findall(f"{m.group(1)} {m.group(2) or ''}".lower()) if w not in _STOP}
    hits: list[tuple[int, str, str]] = []
    for path, body in _FILE.findall(text.split("Excerpts:", 1)[-1]):
        for raw in body.splitlines():
            n = _NUMBERED.match(raw)
            line = n.group(2) if n else raw
            if len(line.strip()) < 12 or _INSTRUCTION.search(line) or _CLAIM.search(line):
                continue
            low = f"{path} {line}".lower()  # a test file's path says what its lines are
            k = sum(1 for t in terms if t in low)
            if k >= 2:
                hits.append((k, path, line.strip()))
    hits.sort(key=lambda h: -h[0])
    n = len(hits)
    level = 0 if n == 0 else 1 if n == 1 else 2 if n == 2 else 3 if n <= 4 else 4
    return {"level": level, "evidence": [{"file": p, "quote": q[:240]} for _, p, q in hits[:2]],
            "feedback": f"Offline review: {n} lines use this item's words."}


def install() -> None:
    FakeChatModel.respond(McqBatch, mcq_batch)
    FakeChatModel.respond(OpenBatch, open_batch)
    FakeChatModel.respond(McqSolutions, solve)
    FakeChatModel.respond(OpenGrades, grade)
    FakeChatModel.respond(ItemReview, review)
