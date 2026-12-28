"""Public routes under /v1/outcome (through the gateway): the hiring team's outcomes for a listing, and a candidate's
released outcome."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Request

from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import SYSTEM_CLAIMS, Database, Tx
from hirevine_core.errors import Problem
from hirevine_core.pagination import DEFAULT_LIMIT, PageLimit, PageNumber, within
from hirevine_events import EventBus

from app.api import schemas
from app.domain import reports as domain
from app.domain import scores
from app.domain.clients import Services
from app.repo import outcome as repo

public = APIRouter(prefix="/v1/outcome", tags=["outcome"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

Manager = require_role("manager")
Candidate = require_role("candidate")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _services(request: Request) -> Services:
    return request.app.state.services


def _workspace(principal: Principal) -> uuid.UUID:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    return principal.workspace_id


def _f(v: Any) -> float | None:
    return float(v) if v is not None else None


def _row(r: dict[str, Any], msg: dict[str, Any] | None = None) -> schemas.CandidateRow:
    relative = None
    if r.get("rank") is not None:
        relative = schemas.Relative(rank=r["rank"], pool_size=r["pool_size"], percentile=r["percentile"],
                                    pool_label=r["pool_label"] or "")
    return schemas.CandidateRow(
        application_id=r["application_id"], candidate_id=r["candidate_id"], candidate_name=r["candidate_name"],
        status=r["status"], absolute=_f(r["absolute"]), coverage_done=r["coverage_done"],
        coverage_total=r["coverage_total"], relative=relative, stages=[schemas.StageScore(**s) for s in r["stages"]],
        reached_final=r["reached_final"], suggested=r["suggested"],
        decision=msg["decision"] if msg else None, message_status=msg["status"] if msg else None,
        flags=list(msg["draft_flags"]) if msg else [])


def _live_row(r: scores.Result) -> dict[str, Any]:
    return {**r.__dict__, "application_id": uuid.UUID(r.application_id), "candidate_id": uuid.UUID(r.candidate_id)}


def _status(report: dict[str, Any], pending: int) -> str:
    if report["status"] in ("released", "empty"):
        return str(report["status"])
    return "drafting" if pending else "ready"


async def _live(request: Request, listing_id: uuid.UUID, workspace_id: uuid.UUID
                ) -> tuple[schemas.OutcomeSummary, list[scores.Result]]:
    listing, results = await domain.live(_services(request), listing_id, workspace_id)
    nodes = scores.scored_nodes(listing["definition"])
    return schemas.OutcomeSummary(listing_id=listing_id, listing_title=listing["title"], status="live",
                                  nodes=[schemas.NodeWeight(**n) for n in nodes]), scores.order(results, len(nodes))


async def _summary(tx: Tx, rep: dict[str, Any]) -> schemas.OutcomeSummary:
    pending = await repo.pending_count(tx, rep["job_id"])
    return schemas.OutcomeSummary(
        listing_id=rep["job_id"], listing_title=rep["listing_title"],
        status=_status(rep, pending),  # type: ignore[arg-type]
        frozen_at=rep["frozen_at"], ready_at=rep["ready_at"], released_at=rep["released_at"],
        nodes=[schemas.NodeWeight(**n) for n in rep["nodes"]], pending=pending,
        counts=await repo.decision_counts(tx, rep["job_id"]))


@public.get("/listings/{listing_id}/summary", response_model=schemas.OutcomeSummary, operation_id="outcome_summary")
async def summary(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.OutcomeSummary:
    """Where the listing's outcomes stand: the scores' weights, and once frozen how many messages are left to draft and
    how many candidates have each decision. The candidates themselves are in `/candidates`."""
    workspace_id = _workspace(principal)
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await repo.report(tx, listing_id)
        if rep is not None:
            return await _summary(tx, rep)
    return (await _live(request, listing_id, workspace_id))[0]


@public.get("/listings/{listing_id}/candidates", response_model=schemas.OutcomeCandidates,
            operation_id="outcome_candidates")
async def candidates(listing_id: uuid.UUID, request: Request, page: PageNumber = 1,
                     page_size: PageLimit = DEFAULT_LIMIT, principal: Principal = Manager) -> schemas.OutcomeCandidates:
    """A page of the listing's candidates, ranked with absolute and relative scores. Live while the listing is open
    (scores move with every new result); frozen once every stage on the closed listing has ended, with each
    candidate's decision and message. A page past the end answers with the last one."""
    workspace_id = _workspace(principal)
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await repo.report(tx, listing_id)
        if rep is not None:
            total = await repo.finals_count(tx, listing_id)
            page = within(page, page_size, total)
            finals = await repo.finals_page(tx, listing_id, offset=(page - 1) * page_size, limit=page_size)
            msgs = await repo.messages_for(tx, [f["application_id"] for f in finals])
            rows = [_row(f, msgs.get(f["application_id"])) for f in finals]
    if rep is None:
        _, results = await _live(request, listing_id, workspace_id)
        total = len(results)
        page = within(page, page_size, total)
        rows = [_row(_live_row(r)) for r in results[(page - 1) * page_size:page * page_size]]
    return schemas.OutcomeCandidates(items=rows, page=page, page_size=page_size, total=total)


@public.get("/listings/{listing_id}", response_model=schemas.OutcomeReport, operation_id="outcome_report",
            deprecated=True)
async def report(listing_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.OutcomeReport:
    """The summary and every candidate at once. Being replaced by `/summary` and `/candidates`: it goes once no app that
    reads it is live."""
    workspace_id = _workspace(principal)
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await repo.report(tx, listing_id)
        if rep is not None:
            finals = await repo.finals(tx, listing_id)
            msgs = await repo.messages_for(tx, [f["application_id"] for f in finals])
            return schemas.OutcomeReport(**(await _summary(tx, rep)).model_dump(),
                                         candidates=[_row(f, msgs.get(f["application_id"])) for f in finals])
    live, results = await _live(request, listing_id, workspace_id)
    return schemas.OutcomeReport(**live.model_dump(), candidates=[_row(_live_row(r)) for r in results])


async def _frozen(tx: Any, listing_id: uuid.UUID) -> dict[str, Any]:
    rep = await repo.report(tx, listing_id, for_update=True)
    if rep is None:
        raise Problem(409, "not_ready", "Outcomes aren't ready yet",
                      detail="They are computed once the listing is closed and every candidate's stage has ended.")
    return rep


def _queue(near: list[dict[str, Any]], application_id: uuid.UUID) -> schemas.MessageQueue | None:
    at = next((i for i, r in enumerate(near) if r["application_id"] == application_id), None)
    if at is None:
        return None
    stops = [schemas.QueueStop(application_id=r["application_id"], candidate_name=r["candidate_name"]) for r in near]
    return schemas.MessageQueue(place=near[at]["place"], total=near[at]["total"],
                                previous=stops[at - 1] if at else None,
                                next=stops[at + 1] if at + 1 < len(stops) else None)


async def _candidate(request: Request, principal: Principal, listing_id: uuid.UUID,
                     application_id: uuid.UUID) -> schemas.CandidateOutcome:
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await repo.report(tx, listing_id)
        if rep is None:
            raise Problem(404, "not_found", "No outcome for this candidate yet")
        final = await repo.final(tx, application_id)
        msg = await repo.message(tx, application_id)
        pending = await repo.pending_count(tx, listing_id)
        near = await repo.neighbours(tx, listing_id, application_id)
    if final is None or final["job_id"] != listing_id:
        raise Problem(404, "not_found", "No outcome for this candidate")
    reached = [s["node_type"] for s in final["stages"] if s["status"] != "not_reached"]
    evidence = await _services(request).evidence(application_id, reached) if final["status"] == "active" else []
    message = None
    if msg is not None:
        message = schemas.Message(
            decision=msg["decision"], status=msg["status"], body=msg["body"], ai_body=msg["ai_body"],
            citations=[schemas.Citation(**c) for c in msg["citations"]], flags=list(msg["draft_flags"]),
            drafted_at=msg["drafted_at"], edited_at=msg["edited_at"], released_at=msg["released_at"],
            model_id=msg["model_id"], prompt_version=msg["prompt_version"])
    return schemas.CandidateOutcome(
        listing_id=listing_id, listing_title=rep["listing_title"],
        report_status=_status(rep, pending),  # type: ignore[arg-type]
        candidate=_row(final, msg), message=message, evidence=[schemas.OutcomeEvidence(**e) for e in evidence],
        queue=_queue(near, application_id))


@public.get("/listings/{listing_id}/candidates/{application_id}", response_model=schemas.CandidateOutcome,
            operation_id="outcome_candidate")
async def candidate(listing_id: uuid.UUID, application_id: uuid.UUID, request: Request,
                    principal: Principal = Manager) -> schemas.CandidateOutcome:
    """One candidate's frozen scores, their message (with what each point cites) and the evidence it can cite."""
    return await _candidate(request, principal, listing_id, application_id)


@public.patch("/listings/{listing_id}/candidates/{application_id}", response_model=schemas.CandidateOutcome,
              operation_id="outcome_edit")
async def edit(listing_id: uuid.UUID, application_id: uuid.UUID, body: schemas.EditOutcome, request: Request,
               principal: Principal = Manager) -> schemas.CandidateOutcome:
    """Change the decision or the message before release. A changed decision without new text is drafted again."""
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await _frozen(tx, listing_id)
        await domain.edit(tx, _bus(request), rep, application_id, decision=body.decision, body=body.body,
                          actor_id=principal.user_id)
    return await _candidate(request, principal, listing_id, application_id)


@public.post("/listings/{listing_id}/candidates/{application_id}/redraft", response_model=schemas.CandidateOutcome,
             operation_id="outcome_redraft")
async def redraft(listing_id: uuid.UUID, application_id: uuid.UUID, request: Request,
                  principal: Principal = Manager) -> schemas.CandidateOutcome:
    """Draft this candidate's message again from the evidence, replacing any edits."""
    async with _db(request).transaction(principal.claims()) as tx:
        rep = await _frozen(tx, listing_id)
        await domain.redraft(tx, _bus(request), rep, application_id)
    return await _candidate(request, principal, listing_id, application_id)


@public.post("/listings/{listing_id}/release", response_model=schemas.Released, operation_id="outcome_release")
async def release(listing_id: uuid.UUID, body: schemas.Release, request: Request,
                  principal: Principal = Manager) -> schemas.Released:
    """Release every candidate's decision and feedback at once. It can't be undone; type the listing's title."""
    _workspace(principal)
    async with _db(request).transaction(principal.claims()) as tx:
        n = await domain.release(tx, _bus(request), listing_id, body.confirm_title, principal.user_id)
    return schemas.Released(released=n)


# ---- candidates ------------------------------------------------------------------------------------


@public.get("/applications/{application_id}/mine", response_model=schemas.MyOutcome, operation_id="outcome_mine")
async def mine(application_id: uuid.UUID, request: Request, principal: Principal = Candidate) -> schemas.MyOutcome:
    """The candidate's decision and feedback, once the hiring team has released outcomes for the listing. Before
    that it doesn't exist here (RLS hides the row)."""
    async with _db(request).transaction(principal.claims()) as tx:
        msg = await repo.message(tx, application_id)
    if msg is None or msg["candidate_id"] != principal.user_id or msg["released_at"] is None:
        raise Problem(404, "outcome_not_released", "No decision yet",
                      detail="Everyone gets their decision and feedback at the same time, when the role closes.")
    return schemas.MyOutcome(
        application_id=application_id, listing_title=msg["listing_title"], company=msg["company"],
        decision="shortlisted" if msg["decision"] == "shortlist" else "not_selected", message=msg["body"],
        steps=[schemas.CandidateStep(label=s["label"], reached=s["reached"]) for s in msg["stage_summary"]
               if s["node_type"] != "outcome"],
        released_at=msg["released_at"])


# ---- internal: analytics -----------------------------------------------------------------------------------------


@internal.post("/decisions", response_model=schemas.Decisions)
async def decisions(body: schemas.DecisionsRequest, request: Request,
                    caller: str = require_service("analytics")) -> schemas.Decisions:
    """Frozen decisions and absolute scores per candidate for closed listings: the shortlist count and the final
    score distribution on the analytics pages. No names, messages, ranks or percentiles."""
    async with _db(request).transaction(SYSTEM_CLAIMS) as tx:
        rows = await repo.decisions(tx, body.listing_ids)
    return schemas.Decisions(rows=[schemas.DecisionRow(
        listing_id=r["listing_id"], application_id=r["application_id"],
        decision=r["decision"] if r["status"] == "active" else None, absolute=_f(r["absolute"]),
        released=bool(r["released"])) for r in rows])
