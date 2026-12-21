"""Absolute and relative match scores (product spec, Match scores). Pure functions, no I/O.

- **Absolute (0 to 100):** the weighted mean of the scores of the steps the candidate completed, with the pipeline's
  weights (defaults: resume 25, take-home 25, assessment 20, interview 30) renormalised over those steps. Steps not
  reached are left out and shown as coverage ("78, based on 2 of 4 steps"). A step that couldn't be scored and was
  never scored by hand doesn't count either.
- **Relative:** the rank among candidates who completed the same set of steps, so someone stopped at resume
  analysis is never ranked against finalists. Ties on the absolute score are broken by the resume score, and equal
  pairs share a rank. A percentile ("83rd") is given only for pools of 10 or more.
- Withdrawn candidates are out of the ranking and get no outcome message.

Candidates never see the relative score: it lives only in `final_reports`, which they can't read, and it is never
sent to the model that drafts their feedback.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from hirevine_pipeline.definition import NODE_LABELS

MIN_POOL_FOR_PERCENTILE = 10
COUNTED = ("scored", "advanced", "stopped")


@dataclass
class Candidate:
    application_id: str
    candidate_id: str
    candidate_name: str
    status: str  # active | withdrawn
    runs: list[dict[str, Any]]  # {node_type, status, score}
    resume_score: float | None = None


@dataclass
class Result:
    application_id: str
    candidate_id: str
    candidate_name: str
    status: str
    absolute: float | None
    coverage_done: int
    coverage_total: int
    stages: list[dict[str, Any]]
    reached_final: bool
    resume_score: float | None
    pool_key: str | None = None
    pool_label: str | None = None
    pool_size: int | None = None
    rank: int | None = None
    percentile: int | None = None
    suggested: str = "not_selected"
    extra: dict[str, Any] = field(default_factory=dict)


def scored_nodes(definition: dict[str, Any]) -> list[dict[str, Any]]:
    """The pipeline's scored steps in order with their weights: [{node_type, label, weight}]."""
    return [{"node_type": n["type"], "label": NODE_LABELS.get(n["type"], n["type"]), "weight": int(n.get("weight", 0))}
            for n in definition["nodes"] if n["type"] != "outcome"]


def _counted(run: dict[str, Any] | None) -> bool:
    return run is not None and run.get("score") is not None and run.get("status") in COUNTED


def absolute(nodes: list[dict[str, Any]], runs: dict[str, dict[str, Any]]) -> float | None:
    done = [n for n in nodes if _counted(runs.get(n["node_type"]))]
    if not done:
        return None
    total = sum(n["weight"] for n in done)
    if total == 0:  # every completed step weighted 0: plain mean
        return round(sum(float(runs[n["node_type"]]["score"]) for n in done) / len(done), 1)
    return round(sum(n["weight"] * float(runs[n["node_type"]]["score"]) for n in done) / total, 1)


def pool_label(nodes: list[dict[str, Any]], key: str) -> str:
    types = key.split(",")
    labels = [n["label"] for n in nodes if n["node_type"] in types]
    if len(labels) == 1:
        return f"Completed {labels[0].lower()} only" if len(nodes) > 1 else f"Completed {labels[0].lower()}"
    if len(labels) == len(nodes):
        return "Completed every step"
    return "Completed " + ", ".join(x.lower() for x in labels[:-1]) + " and " + labels[-1].lower()


def percentile(rank: int, size: int) -> int | None:
    """"3 of 12" is the 83rd percentile: the share of the pool at or below this candidate."""
    if size < MIN_POOL_FOR_PERCENTILE:
        return None
    return round(100 * (size - rank + 1) / size)


def compute(definition: dict[str, Any], candidates: list[Candidate]) -> list[Result]:
    nodes = scored_nodes(definition)
    results: list[Result] = []
    for c in candidates:
        runs = {r["node_type"]: r for r in c.runs}
        stages = []
        for n in nodes:
            run = runs.get(n["node_type"])
            stages.append({"node_type": n["node_type"], "label": n["label"], "weight": n["weight"],
                           "status": run["status"] if run else "not_reached",
                           "score": float(run["score"]) if run and run.get("score") is not None else None,
                           "counted": _counted(run) and c.status == "active"})
        active = c.status == "active"
        reached_final = active and "outcome" in runs and runs["outcome"].get("status") != "withdrawn"
        results.append(Result(
            application_id=c.application_id, candidate_id=c.candidate_id, candidate_name=c.candidate_name,
            status=c.status, absolute=absolute(nodes, runs) if active else None,
            coverage_done=sum(1 for s in stages if s["counted"]), coverage_total=len(nodes), stages=stages,
            reached_final=reached_final, resume_score=c.resume_score,
            suggested="shortlist" if reached_final else "not_selected"))
    rank_pools(nodes, results)
    return results


def rank_pools(nodes: list[dict[str, Any]], results: list[Result]) -> None:
    pools: dict[str, list[Result]] = {}
    for r in results:
        if r.status != "active" or r.absolute is None:
            continue
        r.pool_key = ",".join(s["node_type"] for s in r.stages if s["counted"])
        r.pool_label = pool_label(nodes, r.pool_key)
        pools.setdefault(r.pool_key, []).append(r)
    for members in pools.values():
        members.sort(key=lambda r: (-(r.absolute or 0), -(r.resume_score or 0), r.candidate_name, r.application_id))
        prev: tuple[float, float] | None = None
        rank = 0
        for i, r in enumerate(members, start=1):
            key = (r.absolute or 0, r.resume_score or 0)
            if key != prev:
                rank, prev = i, key
            r.rank = rank
            r.pool_size = len(members)
            r.percentile = percentile(rank, len(members))


def order(results: list[Result], nodes_count: int) -> list[Result]:
    """For the hiring team's table: the furthest pools first (most steps completed), then rank; candidates without a
    score, then withdrawn ones, last."""
    def key(r: Result) -> tuple[int, int, int, str]:
        if r.status != "active":
            return (3, 0, 0, r.candidate_name)
        if r.absolute is None:
            return (2, 0, 0, r.candidate_name)
        return (0 if r.reached_final else 1, -r.coverage_done, r.rank or 0, r.candidate_name)
    return sorted(results, key=key)
