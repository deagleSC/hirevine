"""Each candidate's questions: a draw from the listing's pool (product spec: "Each candidate gets questions
drawn from a larger pool").

The draw takes the node's mix of multiple-choice and open questions and its difficulty split, picks at random
within each difficulty (seeded by the stage run, so a repeated invite draws the same paper), fills any gap from
the neighbouring difficulties, and spreads skills by preferring the least-used skill so far. Multiple choice
comes first, then open questions, each easiest first.
"""

from __future__ import annotations

import random
from typing import Any

from app.graphs.oa_generate import per_candidate, split

ORDER = {"easy": 0, "medium": 1, "hard": 2}
FALLBACK = {"easy": ["medium", "hard"], "medium": ["easy", "hard"], "hard": ["medium", "easy"]}


def _pick(pool: list[dict[str, Any]], n: int, difficulty: str, rng: random.Random) -> list[dict[str, Any]]:
    by_diff: dict[str, list[dict[str, Any]]] = {d: [] for d in ORDER}
    for q in pool:
        by_diff.setdefault(q["difficulty"], []).append(q)
    for qs in by_diff.values():
        rng.shuffle(qs)
    chosen: list[dict[str, Any]] = []
    used: dict[str, int] = {}

    def take(d: str) -> bool:
        if not by_diff.get(d):
            return False
        qs = by_diff[d]
        best = min(range(len(qs)), key=lambda i: used.get(qs[i].get("skill", ""), 0))
        q = qs.pop(best)
        used[q.get("skill", "")] = used.get(q.get("skill", ""), 0) + 1
        chosen.append(q)
        return True

    for d, count in split(n, difficulty).items():
        for _ in range(count):
            if not take(d):
                any(take(alt) for alt in FALLBACK[d])
    return sorted(chosen, key=lambda q: ORDER.get(q["difficulty"], 1))


def draw(pool: list[dict[str, Any]], *, question_count: int, mcq_share: int, difficulty: str, seed: str
         ) -> list[dict[str, Any]]:
    """The candidate's questions, in the order shown. Fewer than asked only when the pool is short."""
    rng = random.Random(seed)  # noqa: S311 - a fair draw, not a secret
    need = per_candidate(question_count, mcq_share)
    out: list[dict[str, Any]] = []
    for kind in ("mcq", "open"):
        out += _pick([q for q in pool if q["kind"] == kind], need[kind], difficulty, rng)
    return out
