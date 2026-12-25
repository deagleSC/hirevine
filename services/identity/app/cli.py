"""Admin accounts are never created through the API. Create one with:

    uv run python -m app.cli create-admin --email admin@example.com --name "Ops"

The password is read from HIREVINE_ADMIN_PASSWORD, or prompted for.

For local testing, `seed` creates one account per role (skipping any that exist):

    uv run python -m app.cli seed
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import os
import sys

from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app.config import get_settings
from app.domain.auth import AuthService
from app.domain.tokens import Signer


async def create_admin(email: str, name: str, password: str) -> None:
    settings = get_settings()
    db = Database(settings.database_url)
    try:
        auth = AuthService(settings, db, EventBus(settings, db), Signer(settings))
        session = await auth.create_account(email=email.strip().lower(), password=password, display_name=name,
                                            role="admin", organisation=None, user_agent="cli")
        print(f"admin created: {session.email} ({session.principal.user_id})")
    except Problem as exc:
        sys.exit(f"{exc.code}: {exc.title}")
    finally:
        await db.dispose()


# Local test accounts. Refused outside local/test so these never exist in a deployed database.
SEED_PASSWORD = "Hirevine!234"
SEED_ACCOUNTS = (
    ("manager@example.com", "Maya Manager", "manager", "Acme"),
    ("candidate@example.com", "Cal Candidate", "candidate", None),
    ("admin@example.com", "Ops", "admin", None),
)


async def seed() -> None:
    settings = get_settings()
    if not settings.is_dev:
        sys.exit(f"seed only runs with APP_ENV=local or test, not {settings.app_env!r}")
    db = Database(settings.database_url)
    try:
        auth = AuthService(settings, db, EventBus(settings, db), Signer(settings))
        for email, name, role, workspace in SEED_ACCOUNTS:
            try:
                await auth.create_account(email=email, password=SEED_PASSWORD, display_name=name, role=role,
                                          organisation=workspace, user_agent="seed")
                print(f"created   {role:<9} {email}")
            except Problem as exc:
                if exc.code != "email_taken":
                    raise
                print(f"exists    {role:<9} {email}")
        print(f"password for all three: {SEED_PASSWORD}")
    finally:
        await db.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-admin")
    c.add_argument("--email", required=True)
    c.add_argument("--name", default="Admin")
    sub.add_parser("seed", help="create local test accounts for each role")
    args = parser.parse_args()
    if args.cmd == "seed":
        asyncio.run(seed())
        return
    password = os.environ.get("HIREVINE_ADMIN_PASSWORD") or getpass.getpass("Password: ")
    asyncio.run(create_admin(args.email, args.name, password))


if __name__ == "__main__":
    main()
