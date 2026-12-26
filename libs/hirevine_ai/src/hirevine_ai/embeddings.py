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

from functools import lru_cache
from typing import TYPE_CHECKING

from pydantic_settings import BaseSettings, SettingsConfigDict

if TYPE_CHECKING:
    from hirevine_ai.embedding_models import MeteredEmbeddings

FAKE_MODEL = "hirevine-hash-256"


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


def embedder(settings: EmbeddingSettings | None = None) -> MeteredEmbeddings:
    """The configured embedder. Raises RuntimeError with an actionable message when it can't be built."""
    from hirevine_ai.embedding_models import HashEmbeddings, MeteredEmbeddings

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
