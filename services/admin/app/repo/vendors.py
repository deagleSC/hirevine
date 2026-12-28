"""SQL for vendor readings and the figures admins type in."""

from __future__ import annotations

import json
from typing import Any

from hirevine_core.db import Tx


async def readings(tx: Tx) -> dict[str, dict[str, Any]]:
    return {r["source"]: r for r in await tx.fetch_all("select * from vendor_readings")}


async def save_reading(tx: Tx, source: str, payload: dict[str, Any] | None, error: str | None) -> None:
    """Keep an answer. A failed check keeps the last good one, with its time, beside the error."""
    await tx.execute(
        "insert into vendor_readings (source, payload, read_at, error) values (:s, cast(:p as jsonb), "
        "case when cast(:p as jsonb) is not null then now() end, :e) on conflict (source) do update set "
        "payload = coalesce(excluded.payload, vendor_readings.payload), "
        "read_at = coalesce(excluded.read_at, vendor_readings.read_at), error = excluded.error, checked_at = now()",
        {"s": source, "p": json.dumps(payload) if payload is not None else None, "e": error})


async def figures(tx: Tx) -> dict[tuple[str, str], dict[str, Any]]:
    return {(r["vendor"], r["figure"]): r for r in await tx.fetch_all("select * from vendor_figures")}


async def set_figure(tx: Tx, vendor: str, figure: str, value: float | None, limit: float | None) -> None:
    await tx.execute(
        "insert into vendor_figures (vendor, figure, value, value_at, max_value) values (:v, :f, "
        "cast(:n as double precision), case when cast(:n as double precision) is not null then now() end, :m) "
        "on conflict (vendor, figure) do update set value = excluded.value, value_at = excluded.value_at, "
        "max_value = excluded.max_value", {"v": vendor, "f": figure, "n": value, "m": limit})


async def database(tx: Tx) -> dict[str, float]:
    """How big our database is, and how many of its connections are taken."""
    row = await tx.fetch_one(
        "select pg_database_size(current_database()) / 1048576.0 as mb, "
        "cast(current_setting('max_connections') as int) as most, "
        "(select count(*) from pg_stat_activity where datname is not null) as open")
    assert row is not None
    return {"size_mb": round(float(row["mb"]), 1), "connections": int(row["open"]), "connections_limit": row["most"]}
