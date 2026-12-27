"""Scoring safeguards: a score that rests on one scoring, on scorings that disagree by two levels, or on a run
that skipped a theme must not count without a person (see REVIEW_FLAGS in domain/sessions.py)."""

from app.graphs.interview_score import do_aggregate, do_verify

THEMES = [{"id": "t1", "name": "Testing", "weight": 3}, {"id": "t2", "name": "APIs", "weight": 3}]
ANSWERS = [{"number": 1, "question": "q", "lines": ["I wrote integration tests for the refunds API."],
            "flagged": set(), "shown": []}]


def run(level1: int, level2: int = 0, *, skip: str | None = None) -> dict:
    quote = {"answer": 1, "quote": "I wrote integration tests for the refunds API."}
    out = {}
    for tid, lvl in (("t1", level1), ("t2", level2)):
        if tid == skip:
            continue
        out[tid] = {"level": lvl, "rationale": "r", "evidence": [quote] if lvl else []}
    return out


def verify(runs: list[dict]) -> set[str]:
    state = {"answers": ANSWERS, "themes": THEMES, "runs": runs, "injection_flags": []}
    return set(do_verify(state)["flags"])


def test_three_agreeing_scorings_raise_no_gate() -> None:
    assert not verify([run(3), run(3), run(3)]) & {"single_scoring", "low_agreement", "incomplete_scoring"}


def test_one_scoring_needs_review() -> None:
    assert "single_scoring" in verify([run(3)])


def test_two_level_disagreement_needs_review() -> None:
    assert "low_agreement" in verify([run(4), run(3), run(2)])


def test_one_level_disagreement_is_tolerated() -> None:
    assert "low_agreement" not in verify([run(3), run(4), run(3)])


def test_a_run_that_skips_a_theme_is_flagged_not_scored_zero() -> None:
    assert "incomplete_scoring" in verify([run(3), run(3, skip="t2"), run(3)])


def test_the_score_uses_the_average_so_a_level_in_between_does_not_swing_it() -> None:
    state = {"answers": ANSWERS, "themes": THEMES, "injection_flags": [],
             "runs": [run(3, 3), run(3, 3), run(4, 3), run(4, 3), run(4, 3)]}
    results = do_verify(state)["results"]
    assert [(r["level"], r["average"]) for r in results] == [(4, 3.6), (3, 3.0)]
    assert do_aggregate({"results": results})["score"] == 82.5
