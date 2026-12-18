"""Ranking stored text chunks for a query: vectors when they exist, words when they don't, fused by rank.

Used by screening's resume search (the interview plan and interviewer ask it for excerpts). Hybrid on purpose:
an embedding finds "built the payments ledger" for "transactions"; BM25 finds the exact tool name an embedding
blurs. Reciprocal rank fusion needs no score calibration between the two. Chunks without a vector (embedded
by another model, or the embedder was down) still rank by words.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

_TOKEN = re.compile(r"[a-z0-9][a-z0-9+#]*")
STOP = frozenset([
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have", "i", "in", "is", "it", "its",
    "of", "on", "or", "our", "that", "the", "their", "this", "to", "was", "we", "were", "will", "with", "you",
    "your", "they", "them", "he", "she", "his", "her", "not", "but", "about", "into", "over", "than", "then",
    "also", "what", "which", "who", "how",
])
RRF_K = 60


def tokens(text: str) -> list[str]:
    return [t for t in _TOKEN.findall(text.lower()) if t not in STOP and len(t) > 1]


def bm25(query: str, docs: Sequence[str], k1: float = 1.2, b: float = 0.75) -> list[float]:
    toks = [Counter(tokens(d)) for d in docs]
    if not toks:
        return []
    n = len(toks)
    avg = sum(sum(t.values()) for t in toks) / n or 1.0
    df = Counter(w for t in toks for w in t)
    out = []
    for t in toks:
        length = sum(t.values()) or 1
        s = 0.0
        for w in set(tokens(query)):
            tf = t.get(w, 0)
            if tf:
                idf = math.log(1 + (n - df[w] + 0.5) / (df[w] + 0.5))
                s += idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * length / avg))
        out.append(s)
    return out


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


@dataclass(frozen=True)
class Hit:
    index: int  # position in the docs given
    score: float  # fused score (higher is better)
    lexical: float
    semantic: float | None


def hybrid(query: str, docs: Sequence[str], vectors: Sequence[Sequence[float] | None] | None = None,
           query_vector: Sequence[float] | None = None, k: int = 3, min_semantic: float = 0.2) -> list[Hit]:
    """The top `k` docs for `query`. A doc counts if it shares a word with the query, or (when vectors are
    given) its cosine similarity is at least `min_semantic`."""
    lex = bm25(query, docs)
    sem: list[float | None] = [None] * len(docs)
    if query_vector is not None and vectors is not None:
        sem = [cosine(query_vector, v) if v else None for v in vectors]
    fused: dict[int, float] = {}
    lex_order = sorted((i for i in range(len(docs)) if lex[i] > 0), key=lambda i: -lex[i])
    for r, i in enumerate(lex_order):
        fused[i] = fused.get(i, 0.0) + 1 / (RRF_K + r + 1)
    sem_order = sorted((i for i in range(len(docs)) if (sem[i] or 0) >= min_semantic), key=lambda i: -(sem[i] or 0))
    for r, i in enumerate(sem_order):
        fused[i] = fused.get(i, 0.0) + 1 / (RRF_K + r + 1)
    ranked = sorted(fused, key=lambda i: (-fused[i], i))[:k]
    return [Hit(i, round(fused[i], 6), round(lex[i], 4), None if sem[i] is None else round(sem[i], 4))  # type: ignore[arg-type]
            for i in ranked]
