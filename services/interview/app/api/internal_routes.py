"""Internal routes (other services only, never exposed by the gateway)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Request

from hirevine_ai.stage_evidence import StageEvidence, item, strength_of_level
from hirevine_core.auth import require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database
from hirevine_core.errors import Problem

from app.graphs.interview_score import LEVEL_WORDS
from app.repo import interview as repo

internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)


def _db(request: Request) -> Database:
    return request.app.state.db


@internal.get("/applications/{application_id}/transcript")
async def transcript(application_id: uuid.UUID, request: Request,
                     caller: str = require_service("outcome")) -> dict[str, list[dict[str, str]]]:
    """What was said, in order, for an exported report."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        s = await repo.session_for_application(tx, application_id)
        turns = await repo.turns(tx, s["id"]) if s else []
    return {"turns": [{"speaker": t["speaker"], "text": t["text"]} for t in turns if t["text"].strip()]}


@internal.get("/applications/{application_id}/evidence", response_model=StageEvidence)
async def evidence(application_id: uuid.UUID, request: Request,
                   caller: str = require_service("outcome")) -> StageEvidence:
    """The scored interview of one application, one item per theme with the candidate's quoted answers, for
    outcome drafts. Nothing before the interview is scored."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        s = await repo.session_for_application(tx, application_id)
    if s is None:
        raise Problem(404, "not_found", "No AI interview for this application")
    themes = (s["result"] or {}).get("themes", []) if s["status"] == "scored" else []
    return StageEvidence(application_id=str(application_id), items=[
        item(ref=f"ai:{t['id']}", node_type="ai_interview", name=t["name"], strength=strength_of_level(int(t["level"])),
             level=f"{LEVEL_WORDS.get(int(t['level']), '')} ({int(t['level'])} of 4)", note=t.get("rationale", ""),
             quotes=[e["quote"] for e in t.get("evidence", [])])
        for t in themes])
