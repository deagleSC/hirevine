"""Embeddings for retrieval (resume excerpts for the interview, Phase 6; the knowledge base later).

EMBEDDING_PROVIDER picks the provider and defaults to MODEL_PROVIDER:
- openrouter: OpenRouter's OpenAI-compatible /embeddings (OPENROUTER_API_KEY), EMBEDDING_MODEL
  `openai/text-embedding-3-small` by default.
- openai: any OpenAI-compatible endpoint (MODEL_BASE_URL and MODEL_API_KEY, or EMBEDDING_BASE_URL and
  EMBEDDING_API_KEY when embeddings come from somewhere else).
- anything LangChain's init_embeddings knows ("bedrock", "google_genai", "ollama", ...).
- fake: a hashing embedder. Deterministic, no network, good enough to rank excerpts that share words.

Vectors are stored with the model that made them, and only vectors of the same model are compared, so changing
EMBEDDING_MODEL never mixes spaces: older chunks fall back to lexical ranking until they are embedded again.
"""

from __future__ import annotations

import hashlib
import math
import re
from functools import lru_cache

from langchain_core.embeddings import Embeddings
from pydantic_settings import BaseSettings, SettingsConfigDict

from hirevine_ai.usage import estimate_tokens, record

FAKE_MODEL = "hirevine-hash-256"
FAKE_DIMS = 256
_WORD = re.compile(r"[a-z0-9][a-z0-9+#.]*")


class EmbeddingSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../../.env"), extra="ignore", frozen=True)

    model_provider: str = "fake"
    embedding_provider: str = ""
    embedding_model: str = "openai/text-embedding-3-small"
    embedding_base_url: str = ""
    embedding_api_key: str = ""
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    model_base_url: str = ""
    model_api_key: str = ""
    request_timeout_s: int = 10
    app_env: str = "local"

    @property
    def provider(self) -> str:
        return self.embedding_provider or self.model_provider

    @property
    def model(self) -> str:
        return FAKE_MODEL if self.provider == "fake" else self.embedding_model


@lru_cache(maxsize=1)
def embedding_settings() -> EmbeddingSettings:
    return EmbeddingSettings()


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


def embedder(settings: EmbeddingSettings | None = None) -> MeteredEmbeddings:
    """The configured embedder. Raises RuntimeError with an actionable message when it can't be built."""
    s = settings or embedding_settings()
    p = s.provider
    if p == "fake":
        if s.app_env not in ("local", "test", "preview"):
            raise RuntimeError("EMBEDDING_PROVIDER=fake is not allowed in production")
        return MeteredEmbeddings(HashEmbeddings(), FAKE_MODEL)
    if p in ("openrouter", "openai"):
        from langchain_openai import OpenAIEmbeddings

        if p == "openrouter":
            key, base = s.embedding_api_key or s.openrouter_api_key, s.embedding_base_url or s.openrouter_base_url
            if not key:
                raise RuntimeError("Embeddings aren't configured: OPENROUTER_API_KEY is not set")
        else:
            key, base = s.embedding_api_key or s.model_api_key, s.embedding_base_url or s.model_base_url
        inner = OpenAIEmbeddings(  # type: ignore[call-arg]
            model=s.embedding_model, api_key=key or None, base_url=base or None, timeout=s.request_timeout_s,
            max_retries=1, check_embedding_ctx_length=False)
        return MeteredEmbeddings(inner, s.embedding_model)
    from langchain.embeddings import init_embeddings

    return MeteredEmbeddings(init_embeddings(s.embedding_model, provider=p), s.embedding_model)
