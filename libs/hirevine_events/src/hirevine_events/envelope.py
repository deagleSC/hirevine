"""The event envelope every service uses: a CloudEvents 1.0 shape with Hirevine's extensions."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from uuid6 import uuid7

from hirevine_core.telemetry import current_trace_id, current_traceparent


class Envelope(BaseModel):
    model_config = ConfigDict(frozen=True)

    specversion: str = "1.0"
    id: uuid.UUID = Field(description="UUID v7; consumers use it to drop duplicates")
    type: str = Field(description="<domain>.<fact>, past tense")
    version: int = Field(1, description="Schema version of data; a breaking change is a new type")
    source: str = Field(description="The publishing service")
    time: datetime
    workspace_id: uuid.UUID | None = Field(description="The tenant; null only for platform events")
    subject: str = Field(description="The main entity ID")
    correlation_id: str = Field(description="Links every event from one action; also the trace ID")
    traceparent: str | None = None
    data: dict[str, Any] = Field(default_factory=dict, description="IDs and small values only")

    @classmethod
    def new(cls, *, type: str, source: str, subject: str | uuid.UUID, data: dict[str, Any],
            workspace_id: uuid.UUID | None, version: int | None = None,
            correlation_id: str | None = None) -> Envelope:
        from hirevine_events.catalog import validate

        spec_version, clean = validate(type, data, version)
        return cls(
            id=uuid.UUID(str(uuid7())), type=type, version=spec_version, source=source,
            time=datetime.now(UTC), workspace_id=workspace_id, subject=str(subject),
            correlation_id=correlation_id or current_trace_id() or uuid.uuid4().hex,
            traceparent=current_traceparent(), data=clean,
        )

    def to_json(self) -> dict[str, Any]:
        return self.model_dump(mode="json")
