"""oa_grade on its own: grading the same answers again gives the same score, even when single gradings skip
points, misquote the answer or disagree with each other. No database: the graph is pure."""

from __future__ import annotations

import re
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest

from hirevine_ai.fake import FakeChatModel

import tests.conftest  # noqa: F401  (MODEL_PROVIDER=fake)
from app.graphs import oa_grade, offline
from app.graphs.schemas import OpenGrades

ANSWER = ("I would run EXPLAIN ANALYZE to read the actual plan.\n"
          "Then run ANALYZE so the planner has fresh statistics after the import.\n"
          "Finally add a composite index on customer_id and created_at.")
QUOTES = {1: "run EXPLAIN ANALYZE to read the actual plan", 2: "run ANALYZE so the planner has fresh statistics",
          3: "add a composite index on customer_id and created_at"}
QUESTIONS = [{"id": "o1", "kind": "open", "prompt": "Fix the slow query.", "skill": "PostgreSQL",
              "rubric": ["Reads the plan", "Refreshes statistics", "Adds a composite index"]}]
ANSWERS = {"o1": {"text": ANSWER}}


def full(number: int, mets: dict[int, int] | None = None, quotes: dict[int, str] | None = None,
         skip: tuple[int, ...] = ()) -> dict[str, Any]:
    mets = mets or {1: 2, 2: 2, 3: 2}
    quotes = {**QUOTES, **(quotes or {})}
    return {"grades": [{"question": number, "feedback": "ok", "points": [
        {"point": j, "met": m, "quote": quotes[j] if m else ""} for j, m in mets.items() if j not in skip]}]}


@contextmanager
def grader(answers: Callable[[int, str], dict[str, Any]]) -> Iterator[list[str]]:
    """Answers each grading call with answers(call_index, prompt); yields the prompts seen."""
    seen: list[str] = []
    lock = threading.Lock()  # the fake model may answer concurrent calls from worker threads

    def respond(messages: list[Any]) -> dict[str, Any]:
        prompt = str(messages[-1].content)
        with lock:
            seen.append(prompt)
            return answers(len(seen) - 1, prompt)

    FakeChatModel.respond(OpenGrades, respond)
    try:
        yield seen
    finally:
        FakeChatModel.respond(OpenGrades, offline.grade)


def number_of(prompt: str) -> int:
    return int(re.search(r"^Question (\d+):", prompt, re.M).group(1))  # type: ignore[union-attr]


async def test_agreeing_gradings_take_two_calls() -> None:
    with grader(lambda i, p: full(number_of(p))) as seen:
        out = await oa_grade.grade(QUESTIONS, ANSWERS)
    assert out["score"] == 100.0 and out["flags"] == []
    assert len(seen) == 2 and out["model_calls"] == 2
    assert all(p["verified"] for p in out["results"][0]["points"])


async def test_a_skipped_answer_or_point_is_asked_for_again() -> None:
    first: list[int] = []

    def answers(i: int, prompt: str) -> dict[str, Any]:
        if "Your earlier grading" in prompt:
            return full(number_of(prompt))
        first.append(i)
        if len(first) == 1:
            return {"grades": []}  # one grading leaves the whole answer out
        return full(number_of(prompt), skip=(3,))  # the other leaves out one point

    with grader(answers) as seen:
        out = await oa_grade.grade(QUESTIONS, ANSWERS)
    assert out["score"] == 100.0 and out["flags"] == []
    assert len(seen) == 4
    assert sum("gave no grade for these points" in p for p in seen) == 2


async def test_a_misquote_is_asked_for_again_and_never_counts() -> None:
    first: list[int] = []

    def answers(i: int, prompt: str) -> dict[str, Any]:
        if "do not appear in the answer" in prompt:
            return full(number_of(prompt))
        first.append(i)
        return full(number_of(prompt), quotes={2: "refreshes the stats"} if len(first) == 1 else None)

    with grader(answers) as seen:
        out = await oa_grade.grade(QUESTIONS, ANSWERS)
    assert out["score"] == 100.0
    assert any('"refreshes the stats"' in p for p in seen)
    assert out["first_try_claimed"] == 6 and out["first_try_valid"] == 5


@pytest.mark.parametrize(("mets", "expected"), [((2, 1, 2), 2), ((2, 0, 0), 0), ((0, 2, 1), 1)])
async def test_disagreeing_gradings_take_the_median_of_three(mets: tuple[int, ...], expected: int) -> None:
    with grader(lambda i, p: full(number_of(p), {1: 2, 2: mets[i], 3: 2})) as seen:
        out = await oa_grade.grade(QUESTIONS, ANSWERS)
    assert len(seen) == 3
    point = out["results"][0]["points"][1]
    assert point["met"] == expected and point["verified"] is (expected > 0)


async def test_regrading_with_a_noisy_grader_gives_the_same_score() -> None:
    """Each call, independently: about one in four skips a point, quotes the answer wrongly or is a point off.
    A single grading would swing; the agreed grade doesn't."""
    import random

    rng = random.Random(7)

    def answers(i: int, prompt: str) -> dict[str, Any]:
        roll = rng.random()
        n = number_of(prompt)
        if roll < 0.08:
            return full(n, skip=(rng.randint(1, 3),))
        if roll < 0.16:
            return full(n, quotes={rng.randint(1, 3): "something the candidate never wrote"})
        if roll < 0.24:
            return full(n, {1: 2, 2: 2, 3: 2} | {rng.randint(1, 3): 1})
        return full(n)

    scores = []
    with grader(answers):
        for _ in range(100):
            scores.append((await oa_grade.grade(QUESTIONS, ANSWERS))["score"])
    # One grading alone would be wrong about one time in four; agreed grades are wrong only when two of three
    # gradings fail on the same point.
    assert sum(s == 100.0 for s in scores) >= 97


async def test_a_call_that_fails_is_asked_again_and_a_dead_model_flags_not_graded() -> None:
    def broken(i: int, prompt: str) -> dict[str, Any]:
        raise ValueError("length limit reached")

    with grader(broken):
        out = await oa_grade.grade(QUESTIONS, ANSWERS)  # no crash
    assert "not_graded" in out["flags"] and out["score"] == 0.0

    first: list[int] = []

    def flaky(i: int, prompt: str) -> dict[str, Any]:
        first.append(i)
        if len(first) == 1:
            raise ValueError("length limit reached")
        return full(number_of(prompt))

    with grader(flaky):
        out = await oa_grade.grade(QUESTIONS, ANSWERS)
    assert out["score"] == 100.0 and out["flags"] == []
