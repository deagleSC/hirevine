"""The absolute and relative scores (product spec, Match scores)."""

from __future__ import annotations

from app.domain import scores
from tests.conftest import definition


def cand(name: str, runs: dict[str, tuple[str, float | None]], status: str = "active") -> scores.Candidate:
    return scores.Candidate(application_id=name, candidate_id=name, candidate_name=name, status=status,
                            runs=[{"node_type": n, "status": s, "score": v} for n, (s, v) in runs.items()],
                            resume_score=runs.get("resume_analysis", ("", None))[1])


DEF = definition(("resume_analysis", "take_home", "online_assessment", "ai_interview"))


def test_absolute_is_the_weighted_mean_of_completed_steps_with_coverage() -> None:
    [r] = scores.compute(DEF, [cand("a", {"resume_analysis": ("advanced", 80), "take_home": ("scored", 70)})])
    # 25 × 80 + 25 × 70 over 50: steps not reached are left out, not counted as 0.
    assert r.absolute == 75.0 and (r.coverage_done, r.coverage_total) == (2, 4)
    assert [s["status"] for s in r.stages] == ["advanced", "scored", "not_reached", "not_reached"]
    [full] = scores.compute(DEF, [cand("b", {"resume_analysis": ("advanced", 80), "take_home": ("advanced", 60),
                                             "online_assessment": ("advanced", 90), "ai_interview": ("advanced", 70),
                                             "outcome": ("invited", None)})])
    assert full.absolute == round((25 * 80 + 25 * 60 + 20 * 90 + 30 * 70) / 100, 1) == 74.0
    assert full.reached_final and full.suggested == "shortlist"


def test_unscored_failed_and_withdrawn() -> None:
    rs = scores.compute(DEF, [
        cand("failed", {"resume_analysis": ("failed", None)}),
        cand("stopped", {"resume_analysis": ("stopped", 40)}),
        cand("gone", {"resume_analysis": ("withdrawn", 90)}, status="withdrawn"),
    ])
    by = {r.application_id: r for r in rs}
    assert by["failed"].absolute is None and by["failed"].rank is None
    assert by["stopped"].absolute == 40.0 and by["stopped"].rank == 1 and by["stopped"].suggested == "not_selected"
    assert by["gone"].absolute is None and by["gone"].rank is None and not by["gone"].stages[0]["counted"]


def test_pools_keep_finalists_apart_and_ties_break_on_the_resume() -> None:
    rs = scores.compute(DEF, [
        cand("f1", {"resume_analysis": ("advanced", 70), "take_home": ("advanced", 90), "outcome": ("invited", None)}),
        cand("f2", {"resume_analysis": ("advanced", 90), "take_home": ("advanced", 70), "outcome": ("invited", None)}),
        cand("r1", {"resume_analysis": ("scored", 95)}),
        cand("r2", {"resume_analysis": ("stopped", 50)}),
        cand("r3", {"resume_analysis": ("stopped", 50)}),
    ])
    by = {r.application_id: r for r in rs}
    # Same absolute (80): the resume score breaks the tie.
    assert (by["f2"].rank, by["f1"].rank, by["f1"].pool_size) == (1, 2, 2)
    assert by["f1"].pool_label == "Completed resume analysis and take-home assignment"
    # A resume-only candidate isn't ranked against finalists, however high.
    assert (by["r1"].rank, by["r1"].pool_size) == (1, 3)
    assert by["r1"].pool_label == "Completed resume analysis only"
    # Equal on both: a shared rank.
    assert by["r2"].rank == by["r3"].rank == 2
    assert all(r.percentile is None for r in rs)  # pools under 10 show only the rank
    ordered = [r.application_id for r in scores.order(rs, 4)]
    assert ordered[:2] == ["f2", "f1"] and ordered[2] == "r1"


def test_percentile_from_ten() -> None:
    assert scores.percentile(3, 12) == 83  # "3 of 12, 83rd percentile" (product spec)
    assert scores.percentile(1, 10) == 100 and scores.percentile(10, 10) == 10
    assert scores.percentile(1, 9) is None
    rs = scores.compute(DEF, [cand(f"c{i}", {"resume_analysis": ("scored", 50 + i)}) for i in range(12)])
    top = next(r for r in rs if r.application_id == "c11")
    assert (top.rank, top.pool_size, top.percentile) == (1, 12, 100)


def test_zero_weights_fall_back_to_a_plain_mean() -> None:
    d = definition(("resume_analysis", "online_assessment"))
    for n in d["nodes"][:-1]:
        n["weight"] = 0
    [r] = scores.compute(d, [cand("a", {"resume_analysis": ("advanced", 80), "online_assessment": ("scored", 60)})])
    assert r.absolute == 70.0
