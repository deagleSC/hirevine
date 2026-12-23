"""Public routes under /v1/builder (through the gateway) and internal routes under /internal."""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse, StreamingResponse

from hirevine_ai import budget
from hirevine_ai.usage import Meter, metering
from hirevine_core import ratelimit
from hirevine_core.auth import Principal, require_role, require_service
from hirevine_core.db import Database
from hirevine_core.errors import Problem
from hirevine_events import EventBus

from app import stream
from app.api import schemas
from app.assistant import answer as assistant
from app.assistant.snapshot import ApplicationClient, Snapshot
from app.config import Settings
from app.graphs.builder_agent import GRAPH, node_label
from app.repo import threads
from app.tools import BUILDER_TOOLS, ToolError

log = logging.getLogger("hirevine.builder")

public = APIRouter(prefix="/v1/builder", tags=["builder"])
internal = APIRouter(prefix="/internal", tags=["internal"], include_in_schema=False)

Manager = require_role("manager")
#: Streaming routes skip the Idempotency-Key store (their responses can't be replayed).
STREAMING_PATHS = ("/v1/builder/threads/*/messages", "/v1/builder/listings/*/ask")


def _db(request: Request) -> Database:
    return request.app.state.db


def _bus(request: Request) -> EventBus:
    return request.app.state.bus


def _workspace(principal: Principal) -> uuid.UUID:
    if principal.workspace_id is None:
        raise Problem(409, "no_workspace", "This account has no workspace")
    return principal.workspace_id


def _proposal(row: dict[str, Any]) -> schemas.Proposal:
    return schemas.Proposal(**{k: row[k] for k in schemas.Proposal.model_fields})


async def _thread_view(db: Database, claims: dict[str, Any], thread_id: uuid.UUID) -> schemas.Thread:
    async with db.transaction(claims) as tx:
        row = await threads.get(tx, thread_id)
        if row is None:
            raise Problem(404, "not_found", "No such conversation")
        msgs = await threads.messages(tx, thread_id)
        props = await threads.proposals(tx, thread_id)
    busy = bool(row["busy_until"] and row["busy_until"] > datetime.now(UTC))
    return schemas.Thread(id=row["id"], listing_id=row["listing_id"], listing_status=row["listing_status"], busy=busy,
                          messages=[schemas.UIMessage(id=str(m["id"]), role=m["role"], parts=m["parts"]) for m in msgs],
                          proposals=[_proposal(p) for p in props])


@public.post("/threads", response_model=schemas.Thread, status_code=status.HTTP_201_CREATED,
             operation_id="builder_create_thread")
async def create_thread(body: schemas.NewThread, request: Request, principal: Principal = Manager) -> schemas.Thread:
    """Start a builder conversation, or open the one that belongs to `listing_id`."""
    workspace_id = _workspace(principal)
    if body.listing_id is not None:
        # The listing must exist in this workspace before a thread can point at it.
        try:
            await BUILDER_TOOLS.call("get_listing", {"workspace_id": workspace_id, "listing_id": body.listing_id},
                                     workspace_id=workspace_id, actor_id=principal.user_id)
        except ToolError as exc:
            raise Problem(404 if exc.status == 404 else 502, "listing_not_found" if exc.status == 404 else exc.code,
                          "No such listing" if exc.status == 404 else exc.title) from exc
    async with _db(request).transaction(principal.claims()) as tx:
        row = await threads.create(tx, workspace_id, principal.user_id, body.listing_id)
    return await _thread_view(_db(request), principal.claims(), row["id"])


@public.get("/threads/{thread_id}", response_model=schemas.Thread, operation_id="builder_get_thread")
async def get_thread(thread_id: uuid.UUID, request: Request, principal: Principal = Manager) -> schemas.Thread:
    return await _thread_view(_db(request), principal.claims(), thread_id)


@public.post("/threads/{thread_id}/messages", operation_id="builder_send_message",
             responses={200: {"description": "AI SDK UI message stream (server-sent events)",
                              "content": {"text/event-stream": {}}}})
async def send_message(thread_id: uuid.UUID, body: schemas.SendMessage, request: Request,
                       principal: Principal = Manager) -> StreamingResponse:
    """One chat turn, streamed in the AI SDK UI message stream format that `useChat` reads."""
    workspace_id = _workspace(principal)
    settings: Settings = request.app.state.settings
    db = _db(request)
    await ratelimit.hit(db, f"builder-turn:{principal.user_id}", ratelimit.Limit(
        settings.turns_per_minute, timedelta(minutes=1), "That's a lot of messages at once. Wait a moment."))
    await ratelimit.hit(db, f"builder-turns:{workspace_id}", ratelimit.Limit(
        settings.turns_per_day, timedelta(days=1), "Your workspace has used today's builder messages. "
        "Try again tomorrow, or edit the listing in the form."))
    try:
        await budget.require(request.app.state.budget, workspace_id)
    except budget.BudgetExceeded as exc:
        raise exc.problem() from None
    async with db.transaction(principal.claims()) as tx:
        thread = await threads.get(tx, thread_id)
        if thread is None:
            raise Problem(404, "not_found", "No such conversation")
        if not await threads.claim_turn(tx, thread_id, settings.turn_timeout_seconds):
            raise Problem(409, "turn_in_progress", "Wait for the current reply to finish")
        earlier = await threads.messages(tx, thread_id)
        pending = any(p["status"] == "pending" for p in await threads.proposals(tx, thread_id))
        await threads.add_message(tx, thread_id, workspace_id, "user", [{"type": "text", "text": body.text}])
    history = [{"role": m["role"], "text": " ".join(p.get("text", "") for p in m["parts"] if p.get("type") == "text")}
               for m in earlier]
    turn = Turn(db, _bus(request), principal, workspace_id, thread, body.text, history, pending)
    return StreamingResponse(turn.run(), media_type="text/event-stream", headers=stream.HEADERS)


class Turn:
    """Runs builder_agent for one message and streams its progress, then its reply."""

    def __init__(self, db: Database, bus: EventBus, principal: Principal, workspace_id: uuid.UUID,
                 thread: dict[str, Any], text: str, history: list[dict[str, str]], pending: bool = False) -> None:
        self.db, self.bus, self.principal, self.workspace_id = db, bus, principal, workspace_id
        self.thread, self.text, self.history, self.pending = thread, text, history, pending

    async def run(self) -> AsyncIterator[str]:
        message_id = uuid.uuid4()
        steps: dict[str, dict[str, Any]] = {}
        listing_id = self.thread["listing_id"]
        meter = Meter()
        try:
            yield stream.start(str(message_id))
            state: dict[str, Any] = {}
            inputs = {"thread_id": self.thread["id"], "workspace_id": self.workspace_id,
                      "actor_id": self.principal.user_id, "listing_id": listing_id, "message": self.text,
                      "history": self.history, "pending_change": self.pending}
            async for mode, chunk in self._metered(inputs, meter):
                if mode == "values":
                    state = dict(chunk)
                    continue
                name = chunk["name"]
                if name not in ("give_up",):
                    done = "result" in chunk
                    steps[name] = {"node": name, "label": node_label(name),
                                   "status": ("error" if chunk.get("error") else "done") if done else "running"}
                    yield stream.data("step", f"step-{name}", steps[name])
            parts, proposal_id = await self._finish(message_id, state, steps, meter)
            listing_id = listing_id or (state.get("created") or {}).get("id")
            for p in parts:
                if p["type"] == "text":
                    yield stream.text("reply", p["text"])
                elif p["type"] != "data-step":
                    yield stream.data(p["type"].removeprefix("data-"), p["id"], p["data"])
            yield stream.finish()
        except ToolError as exc:
            log.warning("builder tool refused: %s", exc.code)
            yield stream.error(exc.detail or exc.title)
            yield stream.finish()
        except (httpx.HTTPError, TimeoutError):
            log.exception("builder turn could not reach a service")
            yield stream.error("We couldn't reach the listing service. Try again in a moment.")
            yield stream.finish()
        except Exception:
            log.exception("builder turn failed")
            yield stream.error("Something went wrong while working on that. Try again.")
            yield stream.finish()
        finally:
            await asyncio.shield(self._release(listing_id))

    async def _metered(self, inputs: dict[str, Any], meter: Meter) -> AsyncIterator[tuple[str, Any]]:
        """The graph's stream, with every model call it makes counted in `meter`."""
        with metering() as m:
            async for item in GRAPH.astream(inputs, stream_mode=["tasks", "values"]):
                yield item
        meter.totals.update(m.totals)

    async def _release(self, listing_id: Any) -> None:
        async with self.db.transaction(self.principal.claims()) as tx:
            await threads.end_turn(tx, self.thread["id"], uuid.UUID(str(listing_id)) if listing_id else None)

    async def _finish(self, message_id: uuid.UUID, state: dict[str, Any], steps: dict[str, dict[str, Any]],
                      meter: Meter) -> tuple[list[dict[str, Any]], uuid.UUID | None]:
        """Store the assistant message (and the proposal) before streaming the reply, so a dropped
        connection loses nothing."""
        parts: list[dict[str, Any]] = [{"type": "data-step", "id": f"step-{k}", "data": v} for k, v in steps.items()]
        parts.append({"type": "text", "text": state.get("reply") or "Done."})
        proposal_id = None
        async with self.db.transaction(self.principal.claims()) as tx:
            if created := state.get("created"):
                parts.append({"type": "data-listing", "id": "listing",
                              "data": {"listing_id": created["id"], "title": created["title"],
                                       "version": created["current_version"], "flags": len(state.get("flags", [])),
                                       "can_publish": created["can_publish"]}})
            if state.get("operations") and state.get("listing"):
                row = await threads.add_proposal(
                    tx, thread_id=self.thread["id"], workspace_id=self.workspace_id,
                    listing_id=state["listing"]["id"], base_version=state["listing"]["current_version"],
                    operations=state["operations"], changes=state.get("changes", []), diff=state.get("diff", []),
                    created_by=self.principal.user_id)
                proposal_id = row["id"]
                parts.append({"type": "data-proposal", "id": f"proposal-{row['id']}",
                              "data": {"proposal_id": str(row["id"]), "base_version": row["base_version"],
                                       "changes": row["changes"], "diff": row["diff"]}})
            if state.get("publish"):
                parts.append({"type": "data-publish", "id": "publish",
                              "data": {"can_publish": bool(state["listing"].get("can_publish", True))}})
            await threads.add_message(tx, self.thread["id"], self.workspace_id, "assistant", parts, message_id)
            if meter.calls:
                await self.bus.publish(tx, self.bus.event(
                    "ai.usage.recorded", subject=self.thread["id"], workspace_id=self.workspace_id,
                    data={"service": "builder", "items": meter.items()}))
        return parts, proposal_id


# ---- pipeline assistant ------------------------------------------------------------------------


@public.post("/listings/{listing_id}/ask", operation_id="builder_ask_pipeline",
             responses={200: {"description": "AI SDK UI message stream (server-sent events)",
                              "content": {"text/event-stream": {}}}})
async def ask_pipeline(listing_id: uuid.UUID, body: schemas.AskPipeline, request: Request,
                       principal: Principal = Manager) -> StreamingResponse:
    """Ask about a listing's candidates: who is waiting on you, where someone is, who scored highest. Read
    only, from the pipeline as it is now. Names never reach the model; the reply links each candidate."""
    workspace_id = _workspace(principal)
    settings: Settings = request.app.state.settings
    db = _db(request)
    await ratelimit.hit(db, f"assistant-turn:{principal.user_id}", ratelimit.Limit(
        settings.questions_per_minute, timedelta(minutes=1), "That's a lot of questions at once. Wait a moment."))
    await ratelimit.hit(db, f"assistant-turns:{workspace_id}", ratelimit.Limit(
        settings.questions_per_day, timedelta(days=1),
        "Your workspace has asked today's questions. Try again tomorrow."))
    try:
        await budget.require(request.app.state.budget, workspace_id)
    except budget.BudgetExceeded as exc:
        raise exc.problem() from None
    try:
        listing = await BUILDER_TOOLS.call("get_listing", {"workspace_id": workspace_id, "listing_id": listing_id},
                                           workspace_id=workspace_id, actor_id=principal.user_id)
    except ToolError as exc:
        raise Problem(404 if exc.status == 404 else 502, "listing_not_found" if exc.status == 404 else exc.code,
                      "No such listing" if exc.status == 404 else exc.title) from exc
    applications: ApplicationClient = request.app.state.applications
    history = [(t.role, t.text) for t in body.history]
    return StreamingResponse(_ask(db, _bus(request), principal, listing_id, listing.model_dump(mode="json"),
                                  applications, body.text, history),
                             media_type="text/event-stream", headers=stream.HEADERS)


async def _ask(db: Database, bus: EventBus, principal: Principal, listing_id: uuid.UUID, listing: dict[str, Any],
               applications: ApplicationClient, question: str, history: list[tuple[str, str]]) -> AsyncIterator[str]:
    workspace_id = _workspace(principal)
    yield stream.start(str(uuid.uuid4()))
    try:
        raw = await applications.snapshot(listing_id, workspace_id)
        snap = Snapshot.build(listing, raw)
        meter = Meter()
        with metering() as m:
            reply = await assistant.answer(snap, question, history)
        meter.totals.update(m.totals)
        yield stream.text("reply", reply)
        if meter.calls:
            async with db.transaction(principal.claims()) as tx:
                await bus.publish(tx, bus.event("ai.usage.recorded", subject=listing_id, workspace_id=workspace_id,
                                                data={"service": "builder", "items": meter.items()}))
    except ToolError as exc:
        log.warning("pipeline assistant refused: %s", exc.code)
        yield stream.error(exc.title)
    except (httpx.HTTPError, TimeoutError):
        log.exception("pipeline assistant could not reach a service")
        yield stream.error("We couldn't read the candidates just now. Try again in a moment.")
    except Exception:
        log.exception("pipeline assistant failed")
        yield stream.error("Something went wrong while answering that. Try again.")
    yield stream.finish()


# ---- proposals ---------------------------------------------------------------------------------


async def _own_proposal(tx: Any, thread_id: uuid.UUID, proposal_id: uuid.UUID) -> dict[str, Any]:
    row = await threads.proposal(tx, proposal_id, for_update=True)
    if row is None or row["thread_id"] != thread_id:
        raise Problem(404, "not_found", "No such change")
    return row


@public.post("/threads/{thread_id}/proposals/{proposal_id}/approve", response_model=schemas.Decision,
             operation_id="builder_approve_proposal",
             responses={202: {"model": schemas.Decision, "description": "Approved; the listing applies it shortly"}})
async def approve(thread_id: uuid.UUID, proposal_id: uuid.UUID, request: Request,
                  principal: Principal = Manager) -> Any:
    """Approve a proposed change. It is applied with a direct call while you wait; if the listing service
    is unreachable, `pipeline.patch.approved` (already in the outbox) applies it as soon as it is back."""
    workspace_id = _workspace(principal)
    db, bus = _db(request), _bus(request)
    async with db.transaction(principal.claims()) as tx:
        row = await _own_proposal(tx, thread_id, proposal_id)
        if row["status"] in ("applied", "approved"):
            return schemas.Decision(proposal=_proposal(row), listing_version=row["applied_version"])
        if row["status"] != "pending":
            raise Problem(409, "proposal_closed", "This change can't be applied any more",
                          detail="It was replaced by a newer suggestion or turned down.", status_now=row["status"])
        row = await threads.decide(tx, proposal_id, "approved", by=principal.user_id)
        await bus.publish(tx, bus.event("pipeline.patch.approved", subject=row["listing_id"], workspace_id=workspace_id,
                                        data={"listing_id": row["listing_id"], "patch_id": proposal_id,
                                              "base_version": row["base_version"]}))
    try:
        result = await BUILDER_TOOLS.call("apply_pipeline_patch", {
            "workspace_id": workspace_id, "actor_id": principal.user_id, "listing_id": row["listing_id"],
            "patch_id": proposal_id, "base_version": row["base_version"], "operations": row["operations"],
            "changes": row["changes"]}, workspace_id=workspace_id, actor_id=principal.user_id)
    except ToolError as exc:
        async with db.transaction(principal.claims()) as tx:
            await threads.decide(tx, proposal_id, "failed", error=exc.title)
        if exc.code == "version_conflict":
            raise Problem(409, "version_conflict", "The pipeline changed since this was suggested",
                          detail="Ask again and I'll suggest the change against the latest version.") from exc
        raise Problem(409 if exc.status < 500 else 502, exc.code, exc.title, detail=exc.detail) from exc
    except (httpx.HTTPError, TimeoutError):
        log.warning("listing unreachable; the approved patch %s will apply from its event", proposal_id)
        return JSONResponse(schemas.Decision(proposal=_proposal(row)).model_dump(mode="json"), status_code=202)
    async with db.transaction(principal.claims()) as tx:
        row = await threads.decide(tx, proposal_id, "applied", applied_version=result.version)  # type: ignore[attr-defined]
    return schemas.Decision(proposal=_proposal(row), listing_version=row["applied_version"])


@public.post("/threads/{thread_id}/proposals/{proposal_id}/reject", response_model=schemas.Decision,
             operation_id="builder_reject_proposal")
async def reject(thread_id: uuid.UUID, proposal_id: uuid.UUID, request: Request,
                 principal: Principal = Manager) -> schemas.Decision:
    async with _db(request).transaction(principal.claims()) as tx:
        row = await _own_proposal(tx, thread_id, proposal_id)
        if row["status"] == "pending":
            row = await threads.decide(tx, proposal_id, "rejected", by=principal.user_id)
    return schemas.Decision(proposal=_proposal(row))


# ---- internal ---------------------------------------------------------------------------------


@internal.get("/patches/{patch_id}", response_model=schemas.InternalPatch)
async def internal_patch(patch_id: uuid.UUID, request: Request,
                         caller: str = require_service("listing")) -> schemas.InternalPatch:
    """The approved patch, for listing's `pipeline.patch.approved` consumer."""
    async with _db(request).transaction() as tx:
        row = await threads.proposal(tx, patch_id)
    if row is None or row["status"] not in ("approved", "applied"):
        raise Problem(404, "not_found", "No approved patch with this ID")
    return schemas.InternalPatch(listing_id=row["listing_id"], workspace_id=row["workspace_id"],
                                 actor_id=row["decided_by"] or row["created_by"], base_version=row["base_version"],
                                 operations=row["operations"], changes=row["changes"])
