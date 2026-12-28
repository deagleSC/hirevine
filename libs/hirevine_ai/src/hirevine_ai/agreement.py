"""One level from several independent scorings of the same thing."""

from __future__ import annotations

import statistics
from collections.abc import Sequence


def average_level(levels: Sequence[int], unverified: int = 0) -> float:
    """The average of the scorings, which is what counts toward the score. The middle one alone turns an answer that
    sits between two levels into a coin toss worth a whole level.

    `unverified` of the zeros are scorings that gave a level but no quote that could be found. While they are fewer
    than half they are left out, so one bad quote doesn't pull down what the others agree on. When the middle level is
    0 nothing counts: the report shows no evidence for it (ADR 0003)."""
    if not levels or statistics.median_high(levels) == 0:
        return 0.0
    kept = sorted(levels)[unverified:] if unverified * 2 < len(levels) else list(levels)
    return round(statistics.fmean(kept), 2)
