"""SQL for the marketing site's daily counts, and our own enquiries by day."""

from __future__ import annotations

from datetime import date
from typing import Any

from hirevine_core.db import Tx

from app.domain.site import ZONE


async def replace(tx: Tx, since: date, counts: dict[tuple[date, str, str], int]) -> None:
    """Late visits still arrive for the last few days, so every day from `since` is written again."""
    await tx.execute("select pg_advisory_xact_lock(hashtext('site_counts'))")
    await tx.execute("delete from site_counts where day >= :d", {"d": since})
    rows = [(d, k, n, c) for (d, k, n), c in counts.items() if d >= since]
    await tx.execute(
        "insert into site_counts (day, kind, name, n) select * from unnest(cast(:d as date[]), cast(:k as text[]), "
        "cast(:n as text[]), cast(:c as int[]))",
        {"d": [r[0] for r in rows], "k": [r[1] for r in rows], "n": [r[2] for r in rows], "c": [r[3] for r in rows]})


async def by_day(tx: Tx, first: date, last: date) -> dict[date, int]:
    rows = await tx.fetch_all("select day, n from site_counts where kind = 'visits' and day between :a and :b",
                              {"a": first, "b": last})
    return {r["day"]: r["n"] for r in rows}


async def top(tx: Tx, kind: str, first: date, last: date, limit: int = 10) -> list[dict[str, Any]]:
    return await tx.fetch_all(
        "select name, sum(n)::int as n from site_counts where kind = :k and day between :a and :b "
        "group by name order by n desc, name limit :l", {"k": kind, "a": first, "b": last, "l": limit})


async def enquiries_by_day(tx: Tx, first: date, last: date) -> dict[date, int]:
    rows = await tx.fetch_all(
        "select (created_at at time zone :z)::date as day, count(*)::int as n from enquiries "
        "where (created_at at time zone :z)::date between :a and :b group by 1", {"z": ZONE, "a": first, "b": last})
    return {r["day"]: r["n"] for r in rows}
