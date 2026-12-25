"""The marketing site's visits, read from Google Analytics with a service account that can only view the property.
Only visitors who accepted cookies are in these figures."""

from __future__ import annotations

import json
import time
from collections import Counter
from datetime import date, datetime
from typing import Any

import httpx
import jwt

from app.config import Settings
from app.domain.vendors import TIMEOUT

TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPE = "https://www.googleapis.com/auth/analytics.readonly"
# The events that apps/marketing/components/site-analytics.tsx sends.
CLICKS = ("contact_us_click", "sign_in_click")

# kind -> what Google calls it, and what is counted.
REPORTS: dict[str, tuple[str | None, str]] = {
    "visits": (None, "sessions"),
    "source": ("sessionDefaultChannelGroup", "sessions"),
    "page": ("pagePath", "screenPageViews"),
    "click": ("eventName", "eventCount"),
}


class SiteVisits:
    """Asks Google. Tests give it a transport of their own."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.s = settings
        self.transport = transport

    @property
    def missing(self) -> str | None:
        """The setting that is still needed, if any."""
        if not self.s.ga_property_id:
            return "ADMIN_GA_PROPERTY_ID"
        return None if self.s.ga_credentials else "ADMIN_GA_CREDENTIALS"

    async def _token(self, client: httpx.AsyncClient) -> str:
        account, now = json.loads(self.s.ga_credentials), int(time.time())
        claim = {"iss": account["client_email"], "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 600}
        resp = await client.post(TOKEN_URL, data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": jwt.encode(claim, account["private_key"], algorithm="RS256")})
        resp.raise_for_status()
        return resp.json()["access_token"]

    async def read(self, since: date) -> dict[tuple[date, str, str], int]:
        """Every count from `since` up to today, by (day, kind, name)."""
        requests: list[dict[str, Any]] = []
        for dimension, metric in REPORTS.values():
            requests.append({
                "dateRanges": [{"startDate": since.isoformat(), "endDate": "today"}],
                "dimensions": [{"name": "date"}, *([{"name": dimension}] if dimension else [])],
                "metrics": [{"name": metric}], "limit": "50000"})
        requests[-1]["dimensionFilter"] = {"filter": {"fieldName": "eventName", "inListFilter": {"values": CLICKS}}}
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=self.transport) as client:
            token = await self._token(client)
            resp = await client.post(
                f"https://analyticsdata.googleapis.com/v1beta/properties/{self.s.ga_property_id}:batchRunReports",
                headers={"authorization": f"Bearer {token}"}, json={"requests": requests})
        resp.raise_for_status()
        counts: Counter[tuple[date, str, str]] = Counter()
        for kind, report in zip(REPORTS, resp.json()["reports"], strict=True):
            for row in report.get("rows") or []:  # left out when nobody visited
                day, *name = (d["value"] for d in row["dimensionValues"])
                counts[datetime.strptime(day, "%Y%m%d").date(), kind, "".join(name)[:300]] += int(
                    row["metricValues"][0]["value"])
        return dict(counts)
