"""The daily AI budget check every piece of AI work makes before it starts (the plan service decides).

Budgets are counted per workspace and for the whole platform, per day in IST. Work already started is
never cut off: the check is made once, before a graph runs. If the plan service can't be reached the
work goes ahead and the miss is logged, because stopping candidates on a plan outage costs more than a
few unbudgeted calls. With no PLAN_URL (unit tests, or running without the plan service) every check
passes.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from typing import Protocol

from hirevine_core.config import ServiceSettings
from hirevine_core.errors import Problem
from hirevine_core.http import call_internal

log = logging.getLogger("hirevine.budget")


@dataclass(frozen=True)
class BudgetStatus:
    allowed: bool
    scope: str | None = None  # workspace | platform, when not allowed
    resets_at: str | None = None


class BudgetExceeded(Exception):
    def __init__(self, status: BudgetStatus) -> None:
        super().__init__(f"daily AI budget reached ({status.scope})")
        self.status = status

    def problem(self) -> Problem:
        """What a person waiting on a request path sees."""
        return Problem(429, "ai_budget_reached", "Hirevine's AI has reached today's limit",
                       detail="Your work is saved. Try again after midnight IST.", scope=self.status.scope,
                       resets_at=self.status.resets_at)


class BudgetGate(Protocol):
    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus: ...


class OpenBudget:
    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
        return BudgetStatus(True)


class HttpBudget:
    def __init__(self, settings: ServiceSettings, plan_url: str) -> None:
        self.settings = settings
        self.plan_url = plan_url

    async def check(self, workspace_id: uuid.UUID | None) -> BudgetStatus:
        path = f"/internal/budget?workspace_id={workspace_id}" if workspace_id else "/internal/budget"
        try:
            resp = await call_internal(self.settings, "plan", self.plan_url, "GET", path)
            if resp.status_code == 200:
                d = resp.json()
                return BudgetStatus(bool(d["allowed"]), d.get("scope"), d.get("resets_at"))
            log.warning("budget check answered %s; going ahead", resp.status_code)
        except Exception as exc:
            log.warning("budget check failed (%s); going ahead", exc)
        return BudgetStatus(True)


async def require(gate: BudgetGate, workspace_id: uuid.UUID | None) -> None:
    status = await gate.check(workspace_id)
    if not status.allowed:
        raise BudgetExceeded(status)


def budget_gate(settings: ServiceSettings, plan_url: str) -> BudgetGate:
    return HttpBudget(settings, plan_url) if plan_url else OpenBudget()
