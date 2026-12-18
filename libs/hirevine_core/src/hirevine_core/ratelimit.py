"""Fixed-window rate limits counted in the service's own `rate_limits` table (ported from v1).

One conditional upsert per hit, so concurrent requests can't overshoot: the count only rises while it is
under the limit, and no row back means the limit is reached. Each hit commits in its own system
transaction, so a request that fails later still counts (the attempt was made).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from hirevine_core.db import Database
from hirevine_core.errors import Problem

EPOCH = datetime(2000, 1, 1, tzinfo=UTC)


@dataclass(frozen=True)
class Limit:
    """`count` uses per `window`, with the words a person sees when they hit it."""

    count: int
    window: timedelta
    message: str = "You're doing that too often. Try again in a little while."


def window_start(now: datetime, window: timedelta) -> datetime:
    return EPOCH + ((now - EPOCH) // window) * window


async def hit(db: Database, key: str, limit: Limit, *, now: datetime | None = None) -> int:
    """Count one use of `key`. Raises 429 `rate_limited` (with `retry_after` seconds) past the limit."""
    t = now or datetime.now(UTC)
    start = window_start(t, limit.window)
    async with db.transaction() as tx:
        row = await tx.fetch_one(
            "insert into rate_limits (key, window_start, count) values (:k, :w, 1) "
            "on conflict (key, window_start) do update set count = rate_limits.count + 1 "
            "where rate_limits.count < :n returning count",
            {"k": key, "w": start, "n": limit.count})
        # Windows long past are useless; trim a few now and then.
        if row and row["count"] == 1:
            await tx.execute("delete from rate_limits where window_start < :old", {"old": t - timedelta(days=2)})
    if row is None or row["count"] > limit.count:
        retry = int((start + limit.window - t).total_seconds()) + 1
        raise Problem(429, "rate_limited", limit.message, retry_after=retry)
    return int(row["count"])
