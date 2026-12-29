"""Cursor pages: nothing falls between two pages, and a link we didn't make is refused rather than crashing."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from hirevine_core.errors import Problem
from hirevine_core.pagination import cut, decode, encode, turn, within

NOW = datetime(2026, 12, 26, 8, 0, 0, 123457, tzinfo=UTC)


@pytest.mark.parametrize("at", [NOW, NOW + timedelta(microseconds=1), datetime(1969, 1, 1, tzinfo=UTC)])
def test_a_cursor_keeps_the_exact_time_and_id(at):
    ident = uuid.uuid4()
    assert decode(encode(at, ident)) == (at, ident)


def test_the_first_page_has_no_cursor():
    assert decode(None) is None and decode("") is None


@pytest.mark.parametrize("cursor", ["abc", "123", "_", f"x_{uuid.uuid4()}", f"{'9' * 30}_{uuid.uuid4()}",
                                    f"{'9' * 5000}_{uuid.uuid4()}"])
def test_a_cursor_we_did_not_make_is_refused(cursor):
    with pytest.raises(Problem) as e:
        decode(cursor)
    assert (e.value.status, e.value.code) == (400, "bad_cursor")


def test_a_page_links_to_the_next_only_when_there_is_one():
    rows = [{"id": uuid.uuid4(), "at": NOW} for _ in range(3)]
    assert cut(rows, 2, "at") == (rows[:2], encode(NOW, rows[1]["id"]))
    assert cut(rows, 3, "at") == (rows, None)
    assert cut([], 3, "at") == ([], None)


@pytest.mark.parametrize(("page", "total", "shown"), [(1, 0, 1), (1, 25, 1), (2, 25, 1), (2, 26, 2), (9, 51, 3)])
def test_a_page_past_the_end_is_the_last_one(page, total, shown):
    assert within(page, 25, total) == shown


async def test_a_list_is_turned_by_page_number_or_by_cursor():
    rows = [{"id": uuid.uuid4(), "at": NOW, "n": n, "total": 5} for n in range(5)]

    async def fetch(limit, offset):
        return rows[offset:offset + limit]

    assert await turn(fetch, 2, 2, "at") == (rows[2:4], {"next_cursor": None, "page": 2, "total": 5})
    # The list got shorter while someone was on its last page.
    assert await turn(fetch, 9, 2, "at") == (rows[4:], {"next_cursor": None, "page": 3, "total": 5})
    assert await turn(fetch, None, 2, "at") == (rows[:2], {"next_cursor": encode(NOW, rows[1]["id"])})

    async def nothing(limit, offset):
        return []

    assert await turn(nothing, 4, 2, "at") == ([], {"next_cursor": None, "page": 1, "total": 0})
