"""Cursor pages: `?cursor=&limit=` in, `{"items": [...], "next_cursor": "..."}` out. Numbered pages, for a table whose
order changes while people read it: `?page=&page_size=` in, `{"items": [...], "page", "page_size", "total"}` out.

A cursor names the last row of a page by its sort time and its ID, so two rows with the same time can't fall between
pages. The query has to order by both, compare both (`(created_at, id) < (:at, :id)`) and fetch one row more than the
limit, which is how `cut` knows there is another page.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Self

from fastapi import Query
from pydantic import BaseModel

from hirevine_core.errors import Problem

DEFAULT_LIMIT = 25
MAX_LIMIT = 100
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
MICROSECOND = timedelta(microseconds=1)

PageLimit = Annotated[int, Query(ge=1, le=MAX_LIMIT)]
Ids = Annotated[list[uuid.UUID] | None, Query(min_length=1, max_length=MAX_LIMIT)]
PageNumber = Annotated[int, Query(ge=1)]
Position = tuple[datetime, uuid.UUID]


class CursorPage[T](BaseModel):
    items: list[T]
    next_cursor: str | None

    @classmethod
    def whole(cls, items: list[T]) -> Self:
        """A short list sent in one go. It has the same shape, so it can start paging without breaking an app."""
        return cls(items=items, next_cursor=None)


class NumberedPage[T](BaseModel):
    items: list[T]
    page: int
    page_size: int
    total: int


def within(page: int, page_size: int, total: int) -> int:
    """The page to show: a list that got shorter while someone was on its last page shows its new last page."""
    return min(page, max(1, -(-total // page_size)))


def encode(at: datetime, ident: uuid.UUID) -> str:
    return f"{(at - EPOCH) // MICROSECOND}_{ident}"


def decode(cursor: str | None) -> Position | None:
    """Where the page starts, or None for the first page. Raises 400 `bad_cursor` for one we didn't make."""
    if not cursor:
        return None
    try:
        micros, _, ident = cursor.partition("_")
        return EPOCH + int(micros) * MICROSECOND, uuid.UUID(ident)
    except (ValueError, OverflowError):
        raise Problem(400, "bad_cursor", "This page link is not valid") from None


def decode_number(cursor: str | None) -> int | None:
    """The same for a list sorted by a number that is unique in it, such as a version: the cursor is that number."""
    if not cursor:
        return None
    if not (cursor.isascii() and cursor.isdigit() and len(cursor) <= 9):
        raise Problem(400, "bad_cursor", "This page link is not valid")
    return int(cursor)


def cut(rows: Sequence[dict[str, Any]], limit: int, at: str) -> tuple[list[dict[str, Any]], str | None]:
    """The page's rows and the cursor for the next one, from up to `limit + 1` rows sorted by `at` and `id`."""
    page = list(rows[:limit])
    return page, encode(page[-1][at], page[-1]["id"]) if len(rows) > limit else None
