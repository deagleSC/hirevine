"""Database access: one async engine per service, connected as that service's own role.

Every unit of work runs in `Database.transaction(claims)`, which sets the request's claims for
row-level security (`app.claims`, read by the `hirevine.claims()` SQL helpers) and runs registered
after-commit callbacks (such as relaying outbox events) only once the commit succeeded.
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

log = logging.getLogger("hirevine.db")

#: Claims for work the service does on its own behalf (sign-up, event consumers, cron jobs).
SYSTEM_CLAIMS: dict[str, Any] = {"role": "system"}

AfterCommit = Callable[[], Awaitable[None]]


class Tx:
    """A transaction: the connection plus callbacks to run after a successful commit."""

    def __init__(self, conn: AsyncConnection, claims: dict[str, Any]) -> None:
        self.conn = conn
        self.claims = claims
        self._after_commit: list[AfterCommit] = []

    def after_commit(self, fn: AfterCommit) -> None:
        self._after_commit.append(fn)

    async def execute(self, sql: str, params: dict[str, Any] | None = None):
        return await self.conn.execute(text(sql), params or {})

    async def fetch_one(self, sql: str, params: dict[str, Any] | None = None) -> dict[str, Any] | None:
        row = (await self.execute(sql, params)).mappings().first()
        return dict(row) if row else None

    async def fetch_all(self, sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        return [dict(r) for r in (await self.execute(sql, params)).mappings().all()]


def to_asyncpg_url(url: str) -> str:
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+asyncpg://" + url[len(prefix):]
    return url


class Database:
    def __init__(self, url: str, pool_size: int = 5, serverless: bool | None = None) -> None:
        if not url:
            raise RuntimeError("DATABASE_URL is not set")
        serverless = bool(os.environ.get("VERCEL")) if serverless is None else serverless
        # Supabase's transaction pooler (port 6543) can't keep prepared statements between queries.
        pooled = ":6543/" in url
        connect_args: dict[str, Any] = {"server_settings": {"application_name": "hirevine"}}
        if pooled:
            connect_args |= {"statement_cache_size": 0,
                             "prepared_statement_name_func": lambda: f"__hv_{uuid.uuid4().hex}__"}
        kwargs: dict[str, Any] = {"poolclass": NullPool} if serverless else {"pool_size": pool_size,
                                                                              "pool_pre_ping": True}
        self.engine: AsyncEngine = create_async_engine(to_asyncpg_url(url), connect_args=connect_args, **kwargs)

    @asynccontextmanager
    async def transaction(self, claims: dict[str, Any] | None = None) -> AsyncIterator[Tx]:
        claims = claims if claims is not None else SYSTEM_CLAIMS
        async with self.engine.connect() as conn:
            tx = Tx(conn, claims)
            async with conn.begin():
                await conn.execute(text("select set_config('app.claims', :c, true)"), {"c": json.dumps(claims)})
                yield tx
            # Committed: run callbacks. A failing callback must not fail the request (the outbox sweep
            # and other recovery paths cover it), so errors are logged, not raised.
            for fn in tx._after_commit:
                try:
                    await fn()
                except Exception:
                    log.exception("after-commit callback failed")

    async def ping(self) -> bool:
        async with self.engine.connect() as conn:
            await conn.execute(text("select 1"))
        return True

    async def dispose(self) -> None:
        await self.engine.dispose()
