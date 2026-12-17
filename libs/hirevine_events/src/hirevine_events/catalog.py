"""The event catalog: each event type, its version and the schema of its `data`.

Only IDs and small values go in `data`, never personal data. A breaking change is a new event type.
Each phase adds the events it needs; Phase 0 has the identity events and the platform test event.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict


class _Data(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class WorkspaceCreatedV1(_Data):
    workspace_id: uuid.UUID
    owner_id: uuid.UUID


class UserDeletedV1(_Data):
    user_id: uuid.UUID


class PlatformPingedV1(_Data):
    """Test event that proves delivery: outbox → Inngest → consumer, exactly once."""

    ping_id: uuid.UUID


@dataclass(frozen=True)
class EventSpec:
    type: str
    version: int
    data: type[_Data]
    producer: str
    consumers: tuple[str, ...]
    meaning: str


CATALOG: dict[str, EventSpec] = {
    s.type: s
    for s in (
        EventSpec("workspace.created", 1, WorkspaceCreatedV1, "identity", ("plan",),
                  "A new workspace exists, and plan adds the free plan grant"),
        EventSpec("user.deleted", 1, UserDeletedV1, "identity",
                  ("application", "screening", "assessment", "interview", "outcome", "notification"),
                  "A user deleted their account, and every service erases or anonymises their data"),
        EventSpec("platform.pinged", 1, PlatformPingedV1, "template", ("template",),
                  "Test event for the delivery path"),
    )
}


def validate(type: str, data: dict[str, Any], version: int | None = None) -> tuple[int, dict[str, Any]]:
    spec = CATALOG.get(type)
    if spec is None:
        raise ValueError(f"Unknown event type {type!r}; add it to hirevine_events.catalog")
    if version is not None and version != spec.version:
        raise ValueError(f"{type} is version {spec.version}, not {version}")
    return spec.version, spec.data.model_validate(data).model_dump(mode="json")
