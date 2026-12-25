"""The marketing site's visits, read from PostHog with a key that can only run queries. Only visitors who accepted
the cookie are in these figures."""

from __future__ import annotations

from collections import Counter
from datetime import date
from typing import Any

import httpx

from app.config import Settings
from app.domain.vendors import TIMEOUT

ZONE = "Asia/Kolkata"
# The events that apps/marketing/components/site-analytics.tsx sends.
CLICKS = ("contact_us_click", "sign_in_click")


def _count(kind: str, name: str, table: str, at: str, since: date, where: str = "") -> str:
    return (f"select toString(toDate(toTimeZone({at}, '{ZONE}'))) as day, '{kind}' as kind, {name} as name, "
            f"count() as n from {table} where {at} >= toDateTime('{since} 00:00:00', '{ZONE}'){where} "
            "group by day, name")


def query(since: date) -> str:
    """One question for all four counts. A visit is a session, on the day it started."""
    clicks = ", ".join(f"'{c}'" for c in CLICKS)
    parts = [
        _count("visits", "''", "sessions", "$start_timestamp", since),
        _count("source", "coalesce($channel_type, 'Unknown')", "sessions", "$start_timestamp", since),
        _count("page", "coalesce(properties.$pathname, '')", "events", "timestamp", since, " and event = '$pageview'"),
        _count("click", "event", "events", "timestamp", since, f" and event in ({clicks})"),
    ]
    # Without a limit of our own, PostHog stops at 100 rows.
    return f"select day, kind, name, n from ({' union all '.join(parts)}) order by day, kind, n desc limit 50000"


class SiteVisits:
    """Asks PostHog. Tests give it a transport of their own."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.s = settings
        self.transport = transport

    @property
    def missing(self) -> str | None:
        """The setting that is still needed, if any."""
        if not self.s.posthog_project_id:
            return "ADMIN_POSTHOG_PROJECT_ID"
        return None if self.s.posthog_api_key else "ADMIN_POSTHOG_API_KEY"

    async def read(self, since: date) -> dict[tuple[date, str, str], int]:
        """Every count from `since` up to today, by (day, kind, name)."""
        body: dict[str, Any] = {"query": {"kind": "HogQLQuery", "query": query(since)}, "name": "admin site visits"}
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=self.transport) as client:
            resp = await client.post(f"{self.s.posthog_url}/api/projects/{self.s.posthog_project_id}/query/",
                                     headers={"authorization": f"Bearer {self.s.posthog_api_key}"}, json=body)
        resp.raise_for_status()
        counts: Counter[tuple[date, str, str]] = Counter()
        for day, kind, name, n in resp.json()["results"]:
            counts[date.fromisoformat(day), kind, name[:300]] += int(n)
        return dict(counts)
