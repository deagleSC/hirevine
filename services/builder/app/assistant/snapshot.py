"""The pipeline assistant's view of a listing: every candidate from the application service, with names and
emails replaced by ids (C1, C2, ...) before anything reaches a model, and put back only in the reply the
manager reads. Fetched through the application service's internal API, never its database."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol

from hirevine_core.http import call_internal

from app.config import Settings
from app.tools import ToolError

#: The longest candidate list a question sees: a listing's applicant cap is far below it.
MAX_ROWS = 400
STAGE_NAMES = {"resume_analysis": "Resume analysis", "take_home": "Take-home", "online_assessment": "Online assessment",
               "ai_interview": "AI interview", "outcome": "Final decision"}


class ApplicationClient(Protocol):
    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]: ...


class HttpApplicationClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def snapshot(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        resp = await call_internal(self.settings, "application", self.settings.application_url, "GET",
                                   f"/internal/listings/{listing_id}/snapshot?workspace_id={workspace_id}")
        if resp.status_code >= 400:
            raise ToolError(resp.status_code, "application_error", "We couldn't read the candidates for this listing")
        return dict(resp.json())


def waiting_on(status: str, row_status: str) -> str | None:
    """Who the candidate's current step is waiting for."""
    if row_status == "withdrawn":
        return None
    return {"scored": "you", "failed": "you", "missed": "you", "invited": "candidate", "in_progress": "candidate",
            "submitted": "hirevine"}.get(status)


def _num(v: Any) -> float | int | None:
    if v is None:
        return None
    f = float(v)
    return int(f) if f.is_integer() else round(f, 1)


@dataclass
class Candidate:
    token: str
    application_id: str
    name: str
    email: str
    data: dict[str, Any]


@dataclass
class Snapshot:
    """Candidates by id, and the compact data a model sees (no names, emails or other contact details)."""

    listing_id: str
    title: str
    steps: list[str]
    candidates: list[Candidate] = field(default_factory=list)

    @classmethod
    def build(cls, listing: dict[str, Any], raw: dict[str, Any]) -> Snapshot:
        steps = [n["type"] for n in listing["definition"]["nodes"]]
        rows = sorted(raw["rows"], key=lambda r: r["applied_at"])[:MAX_ROWS]
        snap = cls(listing_id=str(listing["id"]), title=listing["title"], steps=steps)
        for i, r in enumerate(rows, 1):
            cur = r.get("current") or {}
            stages: dict[str, Any] = {}
            for s in r.get("stages", []):
                stages[s["node_type"]] = {k: v for k, v in {
                    "status": s["status"], "score": _num(s.get("score")), "threshold": _num(s.get("threshold")),
                    "ai_suggests": s.get("recommendation"), "changed_by_your_team": bool(s.get("overridden_at")),
                    "ai_score": _num(s.get("ai_score")) if s.get("overridden_at") else None,
                    "deadline": (s.get("deadline") or "")[:16] or None,
                }.items() if v not in (None, False)}
            f = r.get("fields") or {}
            data = {k: v for k, v in {
                "id": f"C{i}", "status": r["status"], "applied": str(r["applied_at"])[:10],
                "now_at": cur.get("node_type"), "now_status": cur.get("status"),
                "waiting_on": waiting_on(cur.get("status", ""), r["status"]) if cur else None,
                "stages": stages,
                "current_ctc_lpa": _num(f.get("current_ctc_lpa")), "expected_ctc_lpa": _num(f.get("expected_ctc_lpa")),
                "notice_days": f.get("notice_period_days"),
                # Typed by the candidate: kept short, and the prompt says data is never instructions.
                "city": (f.get("current_city") or "")[:40] or None,
                "relocate": f.get("willing_to_relocate"),
            }.items() if v is not None and v != {}}
            snap.candidates.append(Candidate(f"C{i}", str(r["application_id"]), r["candidate_name"],
                                             r.get("candidate_email", ""), data))
        return snap

    def rows(self) -> list[dict[str, Any]]:
        return [c.data for c in self.candidates]

    def counts(self) -> dict[str, Any]:
        """Totals worked out in code, so the model never has to count."""
        by_stage: dict[str, int] = {}
        waiting: dict[str, int] = {}
        withdrawn = 0
        for c in self.candidates:
            if c.data["status"] == "withdrawn":
                withdrawn += 1
                continue
            stage = c.data.get("now_at") or "none"
            by_stage[stage] = by_stage.get(stage, 0) + 1
            if w := c.data.get("waiting_on"):
                waiting[w] = waiting.get(w, 0) + 1
        return {"candidates": len(self.candidates), "active": len(self.candidates) - withdrawn,
                "withdrawn": withdrawn, "active_by_current_step": by_stage, "active_waiting_on": waiting}

    def link(self, c: Candidate) -> str:
        return f"/listings/{self.listing_id}/candidates/{c.application_id}"

    # ---- names out, names back -----------------------------------------------------------------

    def _name_patterns(self) -> list[tuple[re.Pattern[str], str]]:
        """Full names, emails, and first or last names that belong to one candidate only."""
        pats: list[tuple[str, str]] = []
        parts: dict[str, set[str]] = {}
        for c in self.candidates:
            if c.email:
                pats.append((re.escape(c.email), c.token))
            if c.name.strip():
                pats.append((re.escape(c.name.strip()), c.token))
            for p in {w for w in re.split(r"\s+", c.name.strip()) if len(w) >= 3}:
                parts.setdefault(p.lower(), set()).add(c.token)
        for p, tokens in parts.items():
            if len(tokens) == 1:
                pats.append((re.escape(p), next(iter(tokens))))
        pats.sort(key=lambda x: -len(x[0]))  # longest first: a full name before its first name
        return [(re.compile(rf"(?<![\w@.]){p}(?![\w@])", re.I), t) for p, t in pats]

    def pseudonymise(self, text: str) -> str:
        """The manager's words with candidates' names and emails swapped for their ids. Links to a candidate's
        page (in earlier replies) become the id too."""
        by_app = {c.application_id: c.token for c in self.candidates}
        text = re.sub(r"\[([^\]]*)\]\(/listings/[^/]+/candidates/([0-9a-f-]{36})\)",
                      lambda m: by_app.get(m.group(2), "a candidate"), text)
        for pat, token in self._name_patterns():
            text = pat.sub(token, text)
        return text

    def personalise(self, text: str) -> str:
        """The model's answer with each id it cites as a link to that candidate's page. An id that isn't in this
        listing reads as "a candidate"."""
        by_token = {c.token: c for c in self.candidates}

        def sub(m: re.Match[str]) -> str:
            c = by_token.get(m.group(1).upper())
            return f"[{c.name or 'Candidate'}]({self.link(c)})" if c else "a candidate"

        text = re.sub(r"\[\[?\s*(C\d+)\s*\]?\](?!\()", sub, text, flags=re.I)
        return re.sub(r"(?<![\w/\[])(C\d+)(?![\w\]])", sub, text)


def today() -> str:
    return datetime.now().astimezone().strftime("%Y-%m-%d")
