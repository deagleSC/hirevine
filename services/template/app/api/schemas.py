from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class Ping(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    created_at: datetime
    delivered: bool
    deliveries: int
    event_id: uuid.UUID | None = None


class WhoAmI(BaseModel):
    user_id: uuid.UUID
    role: str
    workspace_id: uuid.UUID | None
    service: str
    trace_id: str | None


class Backlog(BaseModel):
    unsent: int
