"""Resume search for the interview: rank one application's redacted chunks for a few queries.

Hybrid (hirevine_ai.retrieval): vectors from the configured embedder when the chunk was embedded by the same
model, BM25 always. If the embedder is down or slow the search still answers, by words only.
"""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass, field
from typing import Any

from hirevine_ai.embeddings import embedder
from hirevine_ai.retrieval import hybrid

log = logging.getLogger("hirevine.screening")

EMBED_TIMEOUT_S = 4.0
#: A chunk with fewer real words than this (a name line, "[EMAIL] | [PHONE]") isn't worth asking about.
MIN_WORDS = 4
_PLACEHOLDER = re.compile(r"\[[A-Z_]+\]")


def substantive(text: str) -> bool:
    return len(re.findall(r"[A-Za-z]{2,}", _PLACEHOLDER.sub(" ", text))) >= MIN_WORDS


@dataclass
class Found:
    excerpts: list[dict[str, Any]] = field(default_factory=list)
    #: Chunks embedded during this search (idx -> vector), to store for next time.
    backfill: dict[int, list[float]] = field(default_factory=dict)


async def rank(rows: list[dict[str, Any]], queries: list[str], k: int, exclude: set[int]
               ) -> tuple[Found, str | None]:
    found = Found()
    rows = [r for r in rows if r["idx"] not in exclude and substantive(r["text"])]
    if not rows:
        return found, None
    model: str | None = None
    vectors: list[list[float] | None] = [None] * len(rows)
    qvecs: list[list[float] | None] = [None] * len(queries)
    try:
        e = embedder()
        model = e.model
        vectors = [list(r["embedding"]) if r["embedding"] and r["embedding_model"] == model else None for r in rows]
        missing = [i for i, v in enumerate(vectors) if v is None]
        texts = list(queries) + [rows[i]["text"] for i in missing]
        out = await asyncio.wait_for(e.aembed_documents(texts), EMBED_TIMEOUT_S)
        qvecs = list(out[: len(queries)])
        for i, v in zip(missing, out[len(queries):], strict=True):
            vectors[i] = v
            found.backfill[rows[i]["idx"]] = v
    except Exception as exc:  # timeout, provider down, not configured
        log.warning("resume search by words only (%s)", exc)
        model = None
        vectors = [None] * len(rows)
        found.backfill = {}
    docs = [r["text"] for r in rows]
    seen: set[int] = set()
    for qi, q in enumerate(queries):
        for h in hybrid(q, docs, vectors, qvecs[qi], k=k):
            r = rows[h.index]
            if r["idx"] in seen:
                continue
            seen.add(r["idx"])
            found.excerpts.append({"idx": r["idx"], "text": r["text"], "start_line": r["start_line"],
                                   "end_line": r["end_line"], "score": h.score, "semantic": h.semantic, "query": qi})
    return found, model
