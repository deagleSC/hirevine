"""Our own migration runner: plain SQL per service schema, not tied to the Supabase dashboard.

For every service folder with a `migrations/` directory it:

1. creates the schema (named after the service) and a login role `svc_<service>` that can reach only
   that schema and the shared `hirevine` helpers;
2. applies the platform tables from hirevine_events (outbox, inbox, idempotency keys, and from Phase 3
   consumer failures, rate limits and the model cache);
3. applies the service's `migrations/*.sql` in file-name order, each in one transaction with
   `search_path` set to the schema, recording a checksum so an edited migration is refused.

Run it as the database owner: `uv run hirevine-migrate` (reads MIGRATE_DATABASE_URL). Role passwords come
from DB_PASSWORD_<SERVICE> or, for local development, DB_SERVICE_PASSWORD.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import os
import re
import sys
from dataclasses import dataclass
from importlib import resources
from pathlib import Path

import asyncpg

PLATFORM_VERSION = "0000_platform"
# Platform migrations in order: (version, file in hirevine_events/sql). Never edit one; add the next.
PLATFORM_MIGRATIONS = ((PLATFORM_VERSION, "platform.sql"), ("0000_platform_02", "platform_02.sql"))
_NAME = re.compile(r"^[a-z][a-z0-9_]*$")


@dataclass(frozen=True)
class Migration:
    version: str
    sql: str

    @property
    def checksum(self) -> str:
        return hashlib.sha256(self.sql.encode()).hexdigest()


def find_root(start: Path | None = None) -> Path:
    if env := os.environ.get("HIREVINE_ROOT"):
        return Path(env)
    here = (start or Path.cwd()).resolve()
    for p in (here, *here.parents):
        if (p / "services").is_dir() and (p / "libs").is_dir():
            return p
    raise SystemExit("Could not find the repo root (a folder with services/ and libs/); set HIREVINE_ROOT")


def schema_for(service: str) -> str:
    name = service.replace("-", "_")
    if not _NAME.match(name):
        raise ValueError(f"Bad service name {service!r}")
    return name


def role_for(service: str) -> str:
    # Tests use their own prefix, so a test run never changes the password of a development role
    # (roles are shared by every database on a Postgres server).
    return f"{os.environ.get('HIREVINE_ROLE_PREFIX', 'svc_')}{schema_for(service)}"


def platform_sql(name: str = "platform.sql") -> str:
    return resources.files("hirevine_events").joinpath(f"sql/{name}").read_text()


def platform_migrations() -> list[Migration]:
    return [Migration(version, platform_sql(name)) for version, name in PLATFORM_MIGRATIONS]


def service_migrations(service_dir: Path) -> list[Migration]:
    files = sorted((service_dir / "migrations").glob("*.sql"))
    return [Migration(f.stem, f.read_text()) for f in files]


def discover(root: Path, only: list[str] | None = None) -> list[Path]:
    dirs = [d for d in sorted((root / "services").iterdir()) if (d / "migrations").is_dir()]
    if only:
        dirs = [d for d in dirs if d.name in only]
    return dirs


def password_for(service: str) -> str | None:
    return os.environ.get(f"DB_PASSWORD_{schema_for(service).upper()}") or os.environ.get("DB_SERVICE_PASSWORD")


async def bootstrap(conn: asyncpg.Connection) -> None:
    sql = resources.files("hirevine_core").joinpath("sql/bootstrap.sql").read_text()
    async with conn.transaction():
        await conn.execute("select pg_advisory_xact_lock(727274)")
        await conn.execute(sql)


async def ensure_schema_and_role(conn: asyncpg.Connection, service: str) -> None:
    schema, role = schema_for(service), role_for(service)
    password = password_for(service)
    async with conn.transaction():
        exists = await conn.fetchval("select 1 from pg_roles where rolname = $1", role)
        if not exists:
            await conn.execute(f'create role "{role}" login noinherit')
        if password:
            # Identifiers are validated above; the password is quoted as a literal by Postgres.
            quoted = await conn.fetchval("select quote_literal($1)", password)
            await conn.execute(f'alter role "{role}" password {quoted}')
        await conn.execute(f'create schema if not exists "{schema}"')
        await conn.execute(f'revoke all on schema "{schema}" from public')
        await conn.execute(f'grant usage on schema "{schema}", hirevine to "{role}"')
        await conn.execute(f'grant execute on all functions in schema hirevine to "{role}"')
        await conn.execute(f'alter role "{role}" set search_path = "{schema}", hirevine')
        defaults = f'alter default privileges in schema "{schema}"'
        await conn.execute(f'{defaults} grant select, insert, update, delete on tables to "{role}"')
        await conn.execute(f'{defaults} grant usage, select on sequences to "{role}"')


async def apply(conn: asyncpg.Connection, service: str, migrations: list[Migration], verbose: bool = True) -> int:
    schema = schema_for(service)
    applied = {r["version"]: r["checksum"] for r in await conn.fetch(
        "select version, checksum from hirevine.schema_migrations where service = $1", service)}
    count = 0
    for m in migrations:
        if m.version in applied:
            if applied[m.version] != m.checksum:
                raise SystemExit(f"{service}/{m.version} changed after it was applied; add a new migration instead")
            continue
        async with conn.transaction():
            await conn.execute(f'set local search_path to "{schema}", hirevine')
            await conn.execute(m.sql)
            await conn.execute(
                "insert into hirevine.schema_migrations (service, version, checksum) values ($1, $2, $3)",
                service, m.version, m.checksum)
        count += 1
        if verbose:
            print(f"applied {service}/{m.version}")
    # Tables created before the default privileges existed (or by another owner) still get grants.
    role = role_for(service)
    async with conn.transaction():
        await conn.execute(f'grant select, insert, update, delete on all tables in schema "{schema}" to "{role}"')
        await conn.execute(f'grant usage, select on all sequences in schema "{schema}" to "{role}"')
    return count


async def migrate(database_url: str, root: Path, only: list[str] | None = None, verbose: bool = True) -> int:
    conn = await asyncpg.connect(database_url.replace("postgresql+asyncpg://", "postgresql://"))
    try:
        await bootstrap(conn)
        total = 0
        for service_dir in discover(root, only):
            service = service_dir.name
            await ensure_schema_and_role(conn, service)
            migrations = [*platform_migrations(), *service_migrations(service_dir)]
            total += await apply(conn, service, migrations, verbose)
        if verbose:
            print(f"done: {total} migration(s) applied")
        return total
    finally:
        await conn.close()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--database-url", default=os.environ.get("MIGRATE_DATABASE_URL", ""))
    parser.add_argument("--service", action="append", help="only these services (repeatable)")
    args = parser.parse_args(argv)
    if not args.database_url:
        sys.exit("Set MIGRATE_DATABASE_URL (the database owner's URL) or pass --database-url")
    asyncio.run(migrate(args.database_url, find_root(), args.service))


if __name__ == "__main__":
    main()
