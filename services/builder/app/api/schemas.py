from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class NewThread(BaseModel):
    model_config = ConfigDict(extra="forbid")

    listing_id: uuid.UUID | None = Field(None, description="Open the chat for an existing listing (one thread each)")


class UIMessage(BaseModel):
    """A message in the AI SDK UI shape, so `useChat` starts from the stored conversation."""

    id: str
    role: Literal["user", "assistant"]
    parts: list[dict[str, Any]]


class Proposal(BaseModel):
    id: uuid.UUID
    listing_id: uuid.UUID
    base_version: int
    operations: list[dict[str, Any]]
    changes: list[str]
    diff: list[dict[str, Any]]
    status: Literal["pending", "approved", "applied", "rejected", "superseded", "failed", "undone"]
    applied_version: int | None
    error: str | None
    created_at: datetime
    decided_at: datetime | None


class Thread(BaseModel):
    id: uuid.UUID
    listing_id: uuid.UUID | None
    listing_status: str | None
    busy: bool
    messages: list[UIMessage]
    proposals: list[Proposal]


class Document(BaseModel):
    """A job description read from a PDF or Word file, as text."""

    text: str
    words: int


class Attachment(BaseModel):
    """The job description sent with a message, read from a file with `/documents`."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)]


class SendMessage(BaseModel):
    model_config = ConfigDict(extra="ignore")

    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20000)] = ""
    attachment: Attachment | None = None
    message_id: Annotated[str, StringConstraints(max_length=100)] | None = None


    @model_validator(mode="after")
    def _something_to_read(self) -> SendMessage:
        if not self.text and self.attachment is None:
            raise ValueError("write a message or attach a job description")
        return self


class Decision(BaseModel):
    proposal: Proposal
    listing_version: int | None = Field(None, description="The pipeline version the change produced, once applied")


class InternalPatch(BaseModel):
    listing_id: uuid.UUID
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    base_version: int
    operations: list[dict[str, Any]]
    changes: list[str]


class AskTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: Annotated[str, StringConstraints(max_length=8000)]


class AskPipeline(BaseModel):
    """A question for the pipeline assistant. The conversation lives in the browser: earlier turns come with
    each question and nothing is stored."""

    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    history: list[AskTurn] = Field(default_factory=list, max_length=20)
