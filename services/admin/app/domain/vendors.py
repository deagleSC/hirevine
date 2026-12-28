"""The vendors we run on: where their dashboards are, how to ask if they are up, and which limits can stop us.

`VENDORS` is the page's list. `Vendors.fetch` asks one source (a status page, or a usage API) and returns plain data
for the `vendor_readings` table; nothing here decides what counts as a warning (see `observability.py`).
Free plan limits were read from each vendor's own pages on Dec 25, 2026. An admin can change a limit on the page
when we move to a paid plan."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import httpx

from hirevine_core.errors import Problem

from app.config import Settings

TIMEOUT = httpx.Timeout(8.0, connect=4.0)
Health = Literal["ok", "degraded", "down", "unknown"]


@dataclass(frozen=True)
class Figure:
    key: str
    label: str
    unit: str
    limit: float | None
    # Where it comes from when nobody types it in: "<source>.<field>" of a reading, or None.
    live: str | None = None
    note: str = ""
    # It starts from zero each month, so one typed in last month says nothing now.
    monthly: bool = False


@dataclass(frozen=True)
class Vendor:
    key: str
    name: str
    purpose: str
    dashboard: str
    status_page: str
    figures: tuple[Figure, ...] = field(default=())
    # The setting that turns its live figures on, when one is needed.
    setting: str | None = None
    note: str = ""


VENDORS: tuple[Vendor, ...] = (
    Vendor("vercel", "Vercel", "Hosts the four sites, the gateway and the services", "https://vercel.com/dashboard",
           "https://www.vercel-status.com", (
               Figure("deployments", "Deployments in the last 24 hours", "deployments", 100, "vercel.last_day"),
               Figure("cpu", "Active CPU this month", "hours", 4, monthly=True,
                      note="Vercel can pause a Hobby team that goes over"),
               Figure("invocations", "Function calls this month", "calls", 1_000_000, monthly=True),
               Figure("transfer", "Data transfer this month", "GB", 100, monthly=True),
           ), "ADMIN_VENDOR_VERCEL_TOKEN"),
    Vendor("supabase", "Supabase", "The database and the uploaded files", "https://supabase.com/dashboard",
           "https://status.supabase.com", (
               Figure("database", "Database size", "MB", 500, "database.size_mb"),
               Figure("egress", "Data sent out this month", "GB", 5, monthly=True),
               Figure("files", "File storage", "GB", 1),
           )),
    Vendor("inngest", "Inngest", "Background jobs and events", "https://app.inngest.com",
           "https://status.inngest.com", (
        Figure("executions", "Executions this month", "executions", 50_000, "inngest.executions",
               note="At the limit, background work stops until next month", monthly=True),
    ), "ADMIN_VENDOR_INNGEST_API_KEY"),
    Vendor("openrouter", "OpenRouter", "The AI models", "https://openrouter.ai/activity",
           "https://status.openrouter.ai", (
        Figure("credit", "Account credit used", "USD", None, "openrouter.credit",
               note="Of all the credit ever bought. When it runs out, every AI step stops until someone adds more"),
        Figure("spend", "Spent on this key", "USD", None, "openrouter.used",
               note="The limit is the one set on the key"),
    )),
    Vendor("livekit", "LiveKit", "Voice interviews", "https://cloud.livekit.io", "https://status.livekit.io", (
        Figure("minutes", "Voice minutes this month", "minutes", 1000, "voice.minutes",
               note="Counted from our finished interviews, so LiveKit's own count can be a little higher",
               monthly=True),
        Figure("inference", "Voice model credit used this month", "USD", 2.5, monthly=True),
    )),
    Vendor("langfuse", "Langfuse", "Traces of AI calls", "https://cloud.langfuse.com",
           "https://status.langfuse.com", (
        Figure("units", "Units this month", "units", 50_000, monthly=True),
    ), note="The services don't send anything to Langfuse yet"),
    Vendor("sentry", "Sentry", "Errors in the sites and services", "https://sentry.io", "https://status.sentry.io", (
        Figure("errors", "Errors in the last 30 days", "errors", 5000, "sentry.errors"),
    ), "ADMIN_VENDOR_SENTRY_TOKEN"),
    Vendor("github", "GitHub Actions", "Checks, migrations and deployments",
           "https://github.com/deagleSC/hirevine/actions", "https://www.githubstatus.com",
           note="Free without a limit, because the repository is public"),
)
BY_KEY = {v.key: v for v in VENDORS}

INDICATORS: dict[str, Health] = {"none": "ok", "minor": "degraded", "maintenance": "degraded", "major": "down",
                                 "critical": "down"}
# How each part of a Datadog status page is doing, from best to worst.
PARTS: dict[str, Health] = {"operational": "ok", "maintenance": "degraded", "degraded": "degraded",
                            "partial_outage": "degraded", "major_outage": "down"}
# Build states, in the words the page uses.
BUILD = {"READY": "live", "ERROR": "failed", "CANCELED": "cancelled", "BLOCKED": "failed"}


class Vendors:
    """Asks the vendors. Tests give it a transport of their own."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.s = settings
        self.transport = transport

    def sources(self) -> list[str]:
        """Everything this class can ask now: every status page, and the APIs whose key is set."""
        on = {"vercel": self.s.vendor_vercel_token, "inngest": self.s.vendor_inngest_api_key,
              "sentry": self.s.vendor_sentry_token and self.s.vendor_sentry_org, "github": True}
        return [*(f"status:{v.key}" for v in VENDORS), *(k for k, v in on.items() if v)]

    async def _get(self, url: str, token: str = "", params: Any = None) -> Any:
        headers = {"accept": "application/json", "user-agent": "admin-status-check"}
        if token:
            headers["authorization"] = f"Bearer {token}"
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=self.transport, follow_redirects=not token) as client:
            resp = await client.get(url, headers=headers, params=params)
        resp.raise_for_status()
        return resp.json()

    async def fetch(self, source: str) -> dict[str, Any]:
        if source.startswith("status:"):
            return await self._status(BY_KEY[source.removeprefix("status:")])
        return await {"vercel": self._vercel, "inngest": self._inngest, "sentry": self._sentry,
                      "github": self._github}[source]()

    async def _status(self, vendor: Vendor) -> dict[str, Any]:
        """Most status pages answer Statuspage's JSON. OpenRouter's is a Datadog page, which only has the file its own
        page reads: a list of parts, some in groups, and the incidents."""
        try:
            data = (await self._get(f"{vendor.status_page}/api/v2/status.json"))["status"]
            return {"health": INDICATORS.get(data["indicator"], "unknown"), "text": str(data["description"])[:200]}
        except (httpx.HTTPStatusError, ValueError, KeyError, TypeError):
            data = await self._get(f"{vendor.status_page}/config.json")
        states = [p["status"] for c in data["components"] for p in c.get("components") or [c]]
        if not states or any(s not in PARTS for s in states):
            raise ValueError("a status we don't know")
        worst = max(states, key=list(PARTS).index)
        # An incident with one model can be open while every part still counts as working.
        incident = next((i["title"] for i in data.get("incidents") or [] if not i.get("resolved")), None)
        text = incident or ("All systems operational" if PARTS[worst] == "ok" else worst.replace("_", " ").capitalize())
        return {"health": PARTS[worst], "text": str(text)[:200]}

    async def _vercel(self) -> dict[str, Any]:
        data = await self._get("https://api.vercel.com/v6/deployments", self.s.vendor_vercel_token,
                               {"teamId": self.s.vercel_team_id, "limit": 100})
        rows = data["deployments"]
        since = (datetime.now(UTC) - timedelta(days=1)).timestamp() * 1000
        return {"last_day": sum(1 for d in rows if d["created"] >= since), "deployments": [{
            "project": d["name"], "state": BUILD.get(d.get("readyState") or d.get("state") or "", "building"),
            "production": d.get("target") == "production", "at": d["created"] / 1000,
            "commit": (d.get("meta") or {}).get("githubCommitSha"),
            "message": ((d.get("meta") or {}).get("githubCommitMessage") or "").split("\n")[0][:120],
            "url": d.get("inspectorUrl"),
        } for d in rows]}

    async def _inngest(self) -> dict[str, Any]:
        data = (await self._get("https://api.inngest.com/v2/account/usage", self.s.vendor_inngest_api_key))["data"]
        # Whole numbers come as text, because JavaScript can't hold every 64-bit one.
        limit = data.get("executionsLimit")
        return {"executions": int(data["executions"]), "limit": int(limit) if limit else None}

    async def _sentry(self) -> dict[str, Any]:
        query = {"statsPeriod": "30d", "interval": "1d", "category": "error", "outcome": "accepted",
                 "field": "sum(quantity)", "groupBy": "outcome"}
        data = await self._get(f"https://sentry.io/api/0/organizations/{self.s.vendor_sentry_org}/stats_v2/",
                               self.s.vendor_sentry_token, query)
        return {"errors": sum(g["totals"]["sum(quantity)"] for g in data["groups"])}

    async def _github(self) -> dict[str, Any]:
        data = await self._get(f"https://api.github.com/repos/{self.s.github_repo}/actions/runs",
                               self.s.vendor_github_token, {"branch": "main", "per_page": 50})
        latest: dict[str, dict[str, Any]] = {}
        for run in data["workflow_runs"]:  # newest first
            latest.setdefault(run["name"], {
                "name": run["name"], "result": run["conclusion"] or "running", "at": run["created_at"],
                "commit": run["head_sha"], "url": run["html_url"]})
        return {"workflows": list(latest.values())}


async def attempt(source: str, call: Any) -> tuple[str, dict[str, Any] | None, str | None]:
    """One source's answer, or why there wasn't one, in words that never hold a key or an address."""
    try:
        return source, await asyncio.wait_for(call, 12), None
    except (TimeoutError, httpx.TimeoutException):
        return source, None, "It didn't answer in time"
    except httpx.HTTPStatusError as e:
        code = e.response.status_code
        return source, None, "It refused our key" if code in (401, 403) else f"It answered with error {code}"
    except (httpx.HTTPError, Problem):
        return source, None, "We couldn't reach it"
    except Exception:
        return source, None, "It answered in a way we don't understand"
