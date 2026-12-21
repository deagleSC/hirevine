"""The metric definitions on small hand-made inputs, without a database."""

from __future__ import annotations

from datetime import UTC, date, datetime

from app.domain import metrics


def test_histogram_has_ten_bins_and_100_falls_in_the_last() -> None:
    bins = metrics.histogram([0, 9.9, 10, 59.9, 60, 99.9, 100, None])
    assert [b["count"] for b in bins] == [2, 1, 0, 0, 0, 1, 1, 0, 0, 2]
    assert bins[0] == {"start": 0, "end": 9, "count": 2} and bins[9]["end"] == 100


def test_rates_and_medians_are_empty_without_data() -> None:
    assert metrics.rate(0, 0) is None and metrics.median([None]) is None
    assert metrics.rate(1, 3) == 0.333 and metrics.median([1, 2, 3, 10]) == 2.5


def test_per_day_counts_in_ist_and_fills_gaps() -> None:
    # 20:00 UTC on the 1st is 01:30 IST on the 2nd.
    times = [datetime(2026, 3, 1, 20, 0, tzinfo=UTC), datetime(2026, 3, 1, 10, 0, tzinfo=UTC)]
    assert metrics.per_day(times, date(2026, 3, 1), date(2026, 3, 3)) == [
        {"day": "2026-03-01", "count": 1}, {"day": "2026-03-02", "count": 1}, {"day": "2026-03-03", "count": 0}]


def _node(t: str, advanced: int, stopped: int) -> dict:
    return {"node_type": t, "advanced": advanced, "stopped": stopped, "pass_rate": metrics.rate(advanced,
            advanced + stopped), "uneven": False}


def test_a_node_that_passes_far_fewer_people_is_flagged_once_it_has_enough_decisions() -> None:
    nodes = [_node("resume_analysis", 8, 2), _node("take_home", 1, 6), _node("ai_interview", 3, 1)]
    metrics.flag_uneven(nodes)
    assert [n["uneven"] for n in nodes] == [False, True, False]
    few = [_node("resume_analysis", 8, 2), _node("take_home", 0, 3)]
    metrics.flag_uneven(few)
    assert not any(n["uneven"] for n in few)


def test_without_the_pipeline_nodes_come_in_the_usual_order() -> None:
    runs = [{"node_type": "ai_interview"}, {"node_type": "resume_analysis"}]
    assert [n["node_type"] for n in metrics.node_order(None, runs)] == ["resume_analysis", "ai_interview"]
    pipeline = [{"type": "resume_analysis", "threshold": 50}, {"type": "take_home"}, {"type": "outcome"}]
    assert metrics.node_order(pipeline, runs) == [
        {"node_type": "resume_analysis", "label": "Resume analysis", "threshold": 50},
        {"node_type": "take_home", "label": "Take-home", "threshold": 60}]
