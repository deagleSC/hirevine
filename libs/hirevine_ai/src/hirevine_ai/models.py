"""The model factory: one primary and one fallback model per task, through OpenRouter's
OpenAI-compatible API. MODEL_PROVIDER=fake returns the schema-driven fake model for tests and e2e."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from langchain_core.language_models import BaseChatModel
from langchain_core.runnables import Runnable
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class AISettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../../.env"), extra="ignore", frozen=True)

    model_provider: Literal["openrouter", "fake"] = "fake"
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    # task -> "primary,fallback" model IDs; tasks without an entry use the default pair.
    model_default: str = "google/gemma-4-31b-it:free,meta-llama/llama-4-maverick:free"
    model_overrides: dict[str, str] = {}
    # Some providers (Gemini, for one) reject strict JSON schemas; set STRUCTURED_STRICT=false for those.
    structured_strict: bool = True
    app_env: str = "local"


@lru_cache(maxsize=1)
def ai_settings() -> AISettings:
    return AISettings()


def models_for(task: str, settings: AISettings | None = None) -> tuple[str, str | None]:
    s = settings or ai_settings()
    pair = [m.strip() for m in s.model_overrides.get(task, s.model_default).split(",") if m.strip()]
    return pair[0], (pair[1] if len(pair) > 1 else None)


def _openrouter(model: str, s: AISettings) -> BaseChatModel:
    from langchain_openai import ChatOpenAI

    # require_parameters: only route to providers that honour response_format, so the JSON schema is
    # enforced instead of the model free-styling the shape (a bare list instead of the object, say).
    return ChatOpenAI(model=model, api_key=s.openrouter_api_key, base_url=s.openrouter_base_url,  # type: ignore[arg-type]
                      timeout=45, max_retries=1, temperature=0, max_completion_tokens=4096,
                      extra_body={"provider": {"require_parameters": True}})


def chat_model(task: str, settings: AISettings | None = None) -> BaseChatModel:
    """The primary model for `task`. Use `structured(task, Schema)` for typed output with a fallback."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        if s.app_env not in ("local", "test", "preview"):
            raise RuntimeError("MODEL_PROVIDER=fake is not allowed in production")
        from hirevine_ai.fake import FakeChatModel

        return FakeChatModel()
    primary, _ = models_for(task, s)
    return _openrouter(primary, s)


def structured[T: BaseModel](task: str, schema: type[T], settings: AISettings | None = None) -> Runnable:
    """Typed output into `schema`. A failed call (bad shape, cut off, timed out) is tried once more on
    the same model, which OpenRouter may send to another host, then on the task's second model."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        return chat_model(task, s).with_structured_output(schema)
    primary, fallback = models_for(task, s)

    def typed(model: str) -> Runnable:
        # strict asks hosts to constrain decoding to the schema rather than treat it as a hint.
        return _openrouter(model, s).with_structured_output(schema, method="json_schema", strict=s.structured_strict)

    return typed(primary).with_fallbacks([typed(primary)] + ([typed(fallback)] if fallback else []))
