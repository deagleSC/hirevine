"""The builder agent's tools. Each is a typed function in the shared registry (MCP-ready) that calls the
listing service's internal API, never its database, so the same function can be served over MCP later."""

from __future__ import annotations

import uuid
from typing import Any, Protocol

from pydantic import BaseModel

from hirevine_ai.tools import ToolRegistry
from hirevine_core.http import call_internal
from hirevine_pipeline import PipelineDefinition, PolicyFlag
from hirevine_pipeline.patches import DiffEntry, Operation

from app.config import Settings

registry = ToolRegistry()


class ToolError(Exception):
    """A refusal from the owning service the agent can explain, with the service's stable code."""

    def __init__(self, status: int, code: str, title: str, detail: str | None = None) -> None:
        super().__init__(title)
        self.status = status
        self.code = code
        self.title = title
        self.detail = detail


class ListingClient(Protocol):
    async def create(self, body: dict[str, Any]) -> dict[str, Any]: ...
    async def get(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]: ...
    async def apply(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]: ...
    async def undo(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]: ...


class HttpListingClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def _call(self, method: str, path: str, **kw: Any) -> dict[str, Any]:
        resp = await call_internal(self.settings, "listing", self.settings.listing_url, method, path, **kw)
        if resp.status_code >= 400:
            try:
                body = resp.json()
            except ValueError:
                body = {}
            raise ToolError(resp.status_code, body.get("code", "listing_error"),
                            body.get("title", "The listing service refused the request"), body.get("detail"))
        return dict(resp.json())

    async def create(self, body: dict[str, Any]) -> dict[str, Any]:
        return await self._call("POST", "/internal/listings", json=body)

    async def get(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        return await self._call("GET", f"/internal/listings/{listing_id}?workspace_id={workspace_id}")

    async def apply(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
        return await self._call("POST", f"/internal/listings/{listing_id}/patches", json=body,
                                idempotency_key=f"patch-{body['patch_id']}")

    async def undo(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
        return await self._call("POST", f"/internal/listings/{listing_id}/undo", json=body,
                                idempotency_key=f"undo-{listing_id}-{body['version']}")


_client: dict[str, ListingClient] = {}


def use_listing_client(client: ListingClient) -> None:
    _client["listing"] = client


def listing_client() -> ListingClient:
    return _client["listing"]


# ---- tools ------------------------------------------------------------------------------------


class GetListingIn(BaseModel):
    workspace_id: uuid.UUID
    listing_id: uuid.UUID


class ListingState(BaseModel):
    id: uuid.UUID
    title: str
    description: str
    status: str
    current_version: int
    definition: PipelineDefinition
    can_publish: bool = True


@registry.tool(name="get_listing", title="Get a listing",
               description="The listing's title, description, status, current pipeline version and pipeline.",
               input=GetListingIn, output=ListingState)
async def get_listing(args: GetListingIn) -> ListingState:
    return ListingState.model_validate(await listing_client().get(args.listing_id, args.workspace_id))


class CreateDraftIn(BaseModel):
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    thread_id: uuid.UUID
    title: str
    summary: str
    description: str
    location: str
    seniority: str | None
    definition: PipelineDefinition
    policy_flags: list[PolicyFlag]


class CreatedDraft(BaseModel):
    id: uuid.UUID
    title: str
    current_version: int
    can_publish: bool


@registry.tool(name="create_listing_draft", title="Create a draft listing",
               description="Saves a draft listing with its first pipeline version. Drafts are private to the "
                           "workspace and never shown to candidates. Calling it again for the same thread returns "
                           "the same draft.",
               input=CreateDraftIn, output=CreatedDraft, read_only=False)
async def create_listing_draft(args: CreateDraftIn) -> CreatedDraft:
    return CreatedDraft.model_validate(await listing_client().create(args.model_dump(mode="json")))


class ApplyPatchIn(BaseModel):
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    listing_id: uuid.UUID
    patch_id: uuid.UUID
    base_version: int
    operations: list[Operation]
    changes: list[str]


class AppliedPatch(BaseModel):
    listing_id: uuid.UUID
    version: int
    applied: bool
    changes: list[str]
    diff: list[DiffEntry]


@registry.tool(name="apply_pipeline_patch", title="Apply an approved pipeline change",
               description="Saves an approved patch as a new pipeline version. Refused if the pipeline changed since "
                           "the patch was proposed. Applying the same patch twice returns the first result.",
               input=ApplyPatchIn, output=AppliedPatch, read_only=False)
async def apply_pipeline_patch(args: ApplyPatchIn) -> AppliedPatch:
    body = args.model_dump(mode="json", exclude={"listing_id"})
    return AppliedPatch.model_validate(await listing_client().apply(args.listing_id, body))


class UndoIn(BaseModel):
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    listing_id: uuid.UUID
    version: int


@registry.tool(name="undo_pipeline_version", title="Undo the latest pipeline change",
               description="Saves the pipeline as it was before the latest version, as a new version. Refused if "
                           "anything changed since.",
               input=UndoIn, output=AppliedPatch, read_only=False)
async def undo_pipeline_version(args: UndoIn) -> AppliedPatch:
    body = args.model_dump(mode="json", exclude={"listing_id"})
    return AppliedPatch.model_validate(await listing_client().undo(args.listing_id, body))


#: The tools each graph may call.
BUILDER_TOOLS = registry.allow(["get_listing", "create_listing_draft", "apply_pipeline_patch",
                                "undo_pipeline_version"])
