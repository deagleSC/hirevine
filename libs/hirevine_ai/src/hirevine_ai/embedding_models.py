"""The embedders themselves, loaded only when one is built (hirevine_ai.embeddings)."""

from __future__ import annotations

import hashlib
import math
import re

from langchain_core.embeddings import Embeddings

from hirevine_ai.usage import estimate_tokens, record

FAKE_DIMS = 256
_WORD = re.compile(r"[a-z0-9][a-z0-9+#.]*")


def _stem(word: str) -> str:
    return word[:6]


class HashEmbeddings(Embeddings):
    """Feature hashing of word stems into 256 dimensions, L2-normalised. Texts sharing words land close."""

    def _one(self, text: str) -> list[float]:
        v = [0.0] * FAKE_DIMS
        for w in _WORD.findall(text.lower()):
            if len(w) < 3:
                continue
            h = int.from_bytes(hashlib.blake2b(_stem(w).encode(), digest_size=4).digest(), "big")
            v[h % FAKE_DIMS] += 1.0 if (h >> 16) & 1 else -1.0
        n = math.sqrt(sum(x * x for x in v)) or 1.0
        return [x / n for x in v]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._one(text)


class MeteredEmbeddings(Embeddings):
    """Counts each embedding call against the current meter (hirevine_ai.usage), as task `embed`."""

    def __init__(self, inner: Embeddings, model: str) -> None:
        self.inner = inner
        self.model = model

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        out = self.inner.embed_documents(texts)
        record("embed", self.model, sum(estimate_tokens(t) for t in texts), 0)
        return out

    def embed_query(self, text: str) -> list[float]:
        out = self.inner.embed_query(text)
        record("embed", self.model, estimate_tokens(text), 0)
        return out

    async def aembed_documents(self, texts: list[str]) -> list[list[float]]:
        out = await self.inner.aembed_documents(texts)
        record("embed", self.model, sum(estimate_tokens(t) for t in texts), 0)
        return out

    async def aembed_query(self, text: str) -> list[float]:
        out = await self.inner.aembed_query(text)
        record("embed", self.model, estimate_tokens(text), 0)
        return out
