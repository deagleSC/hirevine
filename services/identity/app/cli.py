"""Admin accounts are never created through the API. Create one with:

    uv run python -m app.cli create-admin --email admin@example.com --name "Ops"

The password is read from HIREVINE_ADMIN_PASSWORD, or prompted for.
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
        session = await auth.sign_up(email=email.strip().lower(), password=password, display_name=name,
                                     role="admin", workspace_name=None, user_agent="cli")
        print(f"admin created: {session.email} ({session.principal.user_id})")
    except Problem as exc:
        sys.exit(f"{exc.code}: {exc.title}")
    finally:
        await db.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-admin")
    c.add_argument("--email", required=True)
    c.add_argument("--name", default="Admin")
    args = parser.parse_args()
    password = os.environ.get("HIREVINE_ADMIN_PASSWORD") or getpass.getpass("Password: ")
    asyncio.run(create_admin(args.email, args.name, password))


if __name__ == "__main__":
    main()
