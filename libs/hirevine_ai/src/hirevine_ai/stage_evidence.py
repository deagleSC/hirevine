"""The evidence a scored stage hands to the outcome service for feedback drafts (Phase 7).

Every scoring service answers `GET /internal/applications/{id}/evidence` with these items: one per criterion,
rubric item, skill or interview theme, with a short note and only quotes that already passed the quote check
(ADR 0003). The outcome draft cites items by `ref`, so feedback can only point at evidence that exists. No scores
of other candidates, names or contact details are in here.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field

Strength = Literal["strong", "adequate", "weak", "none"]

MAX_QUOTES = 2
MAX_QUOTE_CHARS = 200
MAX_NOTE_CHARS = 400


class EvidenceItem(BaseModel):
    ref: str = Field(description="Stable id the outcome draft cites, such as th:r1 or ai:t2")
    node_type: str
    name: str
    strength: Strength
    level: str = Field(description="The result in words, such as 'Strong (3 of 4)'")
    note: str = ""
    quotes: list[str] = []


class StageEvidence(BaseModel):
    application_id: str
    items: list[EvidenceItem]


def strength_of_level(level: int, top: int = 4) -> Strength:
    """A 0..top rubric level in words: the top two levels are strong."""
    if level <= 0:
        return "none"
    if level >= top - 1:
        return "strong"
    return "adequate" if level >= top / 2 else "weak"


def strength_of_percent(score: float) -> Strength:
    if score >= 75:
        return "strong"
    if score >= 50:
        return "adequate"
    return "weak" if score > 0 else "none"


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:32] or "x"


def item(*, ref: str, node_type: str, name: str, strength: Strength, level: str, note: str = "",
         quotes: list[str] | None = None) -> EvidenceItem:
    """An item with its note and quotes cut to size."""
    return EvidenceItem(ref=ref, node_type=node_type, name=name[:120], strength=strength, level=level,
                        note=(note or "")[:MAX_NOTE_CHARS],
                        quotes=[q[:MAX_QUOTE_CHARS] for q in (quotes or []) if q and q.strip()][:MAX_QUOTES])
