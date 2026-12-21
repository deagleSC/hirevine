"""Internal routes (other services only, never exposed by the gateway)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Request

from hirevine_ai.stage_evidence import EvidenceItem, StageEvidence, item, slug, strength_of_level, strength_of_percent
from hirevine_core.auth import require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_core.errors import Problem

from app.repo import assessment as oa_repo
from app.repo import takehome as th_repo

internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

LEVELS = {0: "No evidence", 1: "Weak", 2: "Adequate", 3: "Strong", 4: "Exceptional"}


def _db(request: Request) -> Database:
    return request.app.state.db


def oa_items(attempt: dict[str, Any]) -> list[EvidenceItem]:
    """One item per skill: the share of the skill's questions answered well, with words the candidate wrote that
    made a rubric point (verified)."""
    grade = attempt.get("grade") or {}
    if attempt.get("status") != "graded" or not grade:
        return []
    out = []
    results = grade.get("results", [])
    for s in grade.get("skills", []):
        quotes = [p["quote"] for r in results if r.get("skill") == s["skill"] and r.get("kind") == "open"
                  for p in r.get("points", []) if p.get("met", 0) > 0 and p.get("verified") and p.get("quote")]
        n = int(s.get("questions") or 0)
        right = [r for r in results if r.get("skill") == s["skill"]]
        feedback = next((r.get("feedback") for r in right if r.get("feedback")), "")
        out.append(item(ref=f"oa:{slug(s['skill'])}", node_type="online_assessment", name=s["skill"],
                        strength=strength_of_percent(float(s["score"])),
                        level=f"{float(s['score']):g}% across {n} question{'' if n == 1 else 's'}",
                        note=feedback, quotes=quotes))
    return out


def takehome_items(t: dict[str, Any]) -> list[EvidenceItem]:
    review = t.get("review") or {}
    if t.get("status") != "reviewed":
        return []
    return [item(ref=f"th:{it['id']}", node_type="take_home", name=it["name"],
                 strength=strength_of_level(int(it["level"])),
                 level=f"{LEVELS.get(int(it['level']), it.get('label', ''))} ({int(it['level'])} of 4)",
                 note=it.get("feedback", ""), quotes=[e["quote"] for e in it.get("evidence", [])])
            for it in review.get("items", [])]


@internal.get("/applications/{application_id}/evidence", response_model=StageEvidence)
async def evidence(application_id: uuid.UUID, request: Request,
                   caller: str = require_service("outcome")) -> StageEvidence:
    """The graded assessment and reviewed take-home of one application, as evidence items for outcome drafts."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        attempt = await oa_repo.attempt_for_application(tx, application_id)
        takehome = await th_repo.for_application(tx, application_id)
    if attempt is None and takehome is None:
        raise Problem(404, "not_found", "No assessment or take-home for this application")
    items = (oa_items(attempt) if attempt else []) + (takehome_items(takehome) if takehome else [])
    return StageEvidence(application_id=str(application_id), items=items)
