"""One listing's candidates as the manager's table and review queue read them: filtered, sorted and cut in SQL."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_core.pagination import decode, encode

# Everyone who applied to a listing with the furthest stage they reached. `reached` is that stage's place in a pipeline
# and `standing` its score, or -1 without one. `waiting` is the same rule as `decide`: the stage is scored, failed or
# missed, and the listing is still open.
_HERE = (
    "with here as ("
    " select a.id, a.candidate_name, a.status, a.created_at, a.stages, a.notice_period_days, a.expected_ctc_lpa,"
    "  lower(a.candidate_name || ' ' || a.candidate_email || ' ' || a.current_city) as words,"
    "  r.node_type, r.status as run_status, r.score, r.recommendation, coalesce(r.score, -1) as standing,"
    "  coalesce(array_position(array['resume_analysis', 'take_home', 'online_assessment', 'ai_interview', 'outcome'],"
    "   r.node_type), 0) as reached,"
    "  (select score from stage_runs where application_id = a.id and node_type = 'resume_analysis') as resume_score,"
    "  (a.status = 'active' and r.node_type <> 'outcome' and r.status in ('scored', 'failed', 'missed')"
    "   and not exists (select 1 from closures where job_id = :job)) is true as waiting"
    " from applications a left join lateral ("
    "  select node_type, status, score, recommendation from stage_runs"
    "  where application_id = a.id order by position desc limit 1) r on true"
    " where a.job_id = :job) "
)

_REVIEW = "reached desc, standing desc, created_at, id"

# Names sort as people read them, whatever their case or accents, which the database's own order wouldn't do.
_SORTS = {
    "waiting": f"waiting desc, status = 'active' desc, {_REVIEW}",
    "resume": "resume_score desc nulls last, created_at, id",
    "newest": "created_at desc, id desc",
    "oldest": "created_at, id",
    "name": 'candidate_name collate "und-x-icu", created_at, id',
    "notice": "notice_period_days nulls last, created_at, id",
    "ctc": "expected_ctc_lpa nulls last, created_at, id",
}

_SHOW = {
    "all": "true",
    "waiting": "waiting",
    "in_progress": "status = 'active' and node_type <> 'outcome' "
                   "and run_status in ('invited', 'in_progress', 'submitted')",
}

Place = tuple[int, Decimal, datetime, uuid.UUID]


@dataclass(frozen=True)
class Who:
    """Which of a listing's candidates: a filter, words to find, and people named by ID."""

    listing_id: uuid.UUID
    show: str = "all"
    search: str = ""
    ids: list[uuid.UUID] | None = None

    def where(self) -> tuple[str, dict[str, Any]]:
        params: dict[str, Any] = {"job": self.listing_id}
        found = []
        if self.show in _SHOW:
            found.append(_SHOW[self.show])
        else:
            found.append("status = 'active' and node_type = :stage")
            params["stage"] = self.show
        for i, word in enumerate(self.search.split()):
            found.append(f"position(lower(:word{i}) in words) > 0")
            params[f"word{i}"] = word
        if self.ids is not None:
            found.append("id = any(:ids)")
            params["ids"] = self.ids
        return " and ".join(f"({f})" for f in found), params


async def count(tx: Tx, who: Who) -> tuple[int, int]:
    """How many there are, and how many of them wait on the manager."""
    where, params = who.where()
    row = await tx.fetch_one(f"{_HERE} select count(*) as n, count(*) filter (where waiting) as waiting from here "
                             f"where {where}", params)
    assert row is not None
    return int(row["n"]), int(row["waiting"])


async def page(tx: Tx, who: Who, *, sort: str, offset: int, limit: int) -> list[uuid.UUID]:
    where, params = who.where()
    rows = await tx.fetch_all(f"{_HERE} select id from here where {where} order by {_SORTS[sort]} "
                              "limit :limit offset :offset", {**params, "limit": limit, "offset": offset})
    return [r["id"] for r in rows]


async def groups(tx: Tx, listing_id: uuid.UUID) -> list[dict[str, Any]]:
    """Candidates per stage, with the withdrawn ones on their own."""
    return await tx.fetch_all(
        f"{_HERE} select case when status = 'withdrawn' then 'withdrawn' else coalesce(node_type, 'none') end as place,"
        " count(*) as n, count(*) filter (where waiting) as waiting,"
        " count(*) filter (where waiting and run_status = 'scored' and recommendation = 'advance') as recommended"
        " from here group by 1", {"job": listing_id})


async def queue(tx: Tx, who: Who, *, after: Place | None, limit: int) -> list[dict[str, Any]]:
    where, params = who.where()
    if after:
        where += " and (-reached, -standing, created_at, id) > (:reached, :standing, :at, :id)"
        params |= {"reached": -after[0], "standing": -after[1], "at": after[2], "id": after[3]}
    return await tx.fetch_all(
        f"{_HERE} select id, candidate_name, stages, created_at, node_type, run_status, score, "
        f"recommendation, resume_score, reached, standing from here where waiting and {where} order by {_REVIEW} "
        "limit :limit", {**params, "limit": limit})


def encode_place(row: dict[str, Any]) -> str:
    """Where a row stands in the review order: its stage, its score in tenths, then when they applied and the ID."""
    return f"{row['reached']}_{int(row['standing'] * 10)}_{encode(row['created_at'], row['id'])}"


def decode_place(cursor: str | None) -> Place | None:
    if not cursor:
        return None
    try:
        reached, tenths, rest = cursor.split("_", 2)
        if not (0 <= int(reached) <= 9 and -10 <= int(tenths) <= 1000):
            raise ValueError
    except ValueError:
        raise Problem(400, "bad_cursor", "This page link is not valid") from None
    position = decode(rest)
    if position is None:
        raise Problem(400, "bad_cursor", "This page link is not valid")
    return int(reached), Decimal(int(tenths)) / 10, *position
