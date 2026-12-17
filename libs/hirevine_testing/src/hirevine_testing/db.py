"""A fresh, migrated database per test session, and the RLS coverage check (ported from v1)."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg

from hirevine_core.migrate import find_root, migrate, role_for

ADMIN_URL = os.environ.get("TEST_ADMIN_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/postgres")
SERVICE_PASSWORD = "test"


def _with_db(url: str, db: str, user: str | None = None, password: str | None = None) -> str:
    parts = urlsplit(url)
    netloc = parts.netloc
    if user is not None:
        host = netloc.rsplit("@", 1)[-1]
        netloc = f"{user}:{password}@{host}"
    return urlunsplit((parts.scheme, netloc, f"/{db}", parts.query, parts.fragment))


def create_test_database(services: list[str], name: str | None = None, root: Path | None = None) -> dict[str, str]:
    """Drop and recreate a database, migrate the given services, and return URLs:
    {"admin": owner URL, "<service>": URL for that service's own role}."""
    db = name or f"hirevine_test_{'_'.join(s.replace('-', '_') for s in services)}"
    with psycopg.connect(ADMIN_URL, autocommit=True) as conn:
        conn.execute(f'drop database if exists "{db}" with (force)')
        conn.execute(f'create database "{db}"')
    admin = _with_db(ADMIN_URL, db)
    os.environ["DB_SERVICE_PASSWORD"] = SERVICE_PASSWORD
    os.environ["HIREVINE_ROLE_PREFIX"] = "test_svc_"
    asyncio.run(migrate(admin, root or find_root(), services, verbose=False))
    urls = {"admin": admin}
    for s in services:
        urls[s] = _with_db(ADMIN_URL, db, role_for(s), SERVICE_PASSWORD)
    return urls


def rls_gaps(admin_url: str, schema: str) -> list[str]:
    """Tables in `schema` without RLS enabled or without any policy."""
    with psycopg.connect(admin_url) as conn:
        rows = conn.execute(
            """
            select c.relname, c.relrowsecurity,
                   (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = %s and c.relkind in ('r', 'p')
            """,
            (schema,),
        ).fetchall()
    return [name for name, rls, policies in rows if not rls or policies == 0]
