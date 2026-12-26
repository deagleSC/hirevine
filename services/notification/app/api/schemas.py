from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from hirevine_core.pagination import CursorPage


class Notification(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    body: str
    link: str = Field(description="A path in the app the reader uses")
    read: bool
    created_at: datetime
    updated_at: datetime = Field(description="The last event counted in, for a rolled-up notification")
    count: int = Field(1, description="How many events a rolled-up notification counts")


class NotificationPage(CursorPage[Notification]):
    unread: int


class MarkRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ids: list[uuid.UUID] | None = Field(None, max_length=200, description="Leave out to mark everything read")


class Unread(BaseModel):
    unread: int


StreamEvent = Literal["unread", "notification"]
