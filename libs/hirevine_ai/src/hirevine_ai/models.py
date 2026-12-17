"""The model factory: one primary and one fallback model per task, through an OpenAI-compatible API.

MODEL_PROVIDER picks the endpoint: openrouter (the default design), or groq or gemini, whose free tiers
are a way round OpenRouter's crowded free models. With groq or gemini, set MODEL_DEFAULT to that
provider's model IDs. MODEL_PROVIDER=fake returns the schema-driven fake model for tests and e2e."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from langchain_core.language_models import BaseChatModel
from langchain_core.runnables import Runnable
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class AISettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../../.env"), extra="ignore", frozen=True)

    model_provider: Literal["openrouter", "groq", "gemini", "fake"] = "fake"
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    # How typed output is requested. Empty picks per provider: tool calls on Groq (most of its models
    # don't take a JSON schema response format), a JSON schema response format elsewhere.
    structured_method: Literal["", "json_schema", "function_calling", "json_mode"] = ""
    # task -> "primary,fallback" model IDs; tasks without an entry use the default pair.
    model_default: str = "google/gemma-4-31b-it:free,meta-llama/llama-4-maverick:free"
    model_overrides: dict[str, str] = {}
    app_env: str = "local"


OPENROUTER_DEFAULT = AISettings.model_fields["model_default"].default


def endpoint(s: AISettings) -> tuple[str, str]:
    """The base URL and API key for the configured provider."""
    match s.model_provider:
        case "groq":
            return s.groq_base_url, s.groq_api_key
        case "gemini":
            return s.gemini_base_url, s.gemini_api_key
        case _:
            return s.openrouter_base_url, s.openrouter_api_key


def check(s: AISettings) -> str | None:
    """What is missing for real models, if anything: a key, or model IDs for a non-OpenRouter provider."""
    if s.model_provider == "fake":
        return None
    if not endpoint(s)[1]:
        return f"{s.model_provider.upper()}_API_KEY is not set"
    if s.model_provider != "openrouter" and s.model_default == OPENROUTER_DEFAULT:
        return f"MODEL_DEFAULT still names OpenRouter models: set it to {s.model_provider} model IDs"
    return None


@lru_cache(maxsize=1)
def ai_settings() -> AISettings:
    return AISettings()


def models_for(task: str, settings: AISettings | None = None) -> tuple[str, str | None]:
    s = settings or ai_settings()
    pair = [m.strip() for m in s.model_overrides.get(task, s.model_default).split(",") if m.strip()]
    return pair[0], (pair[1] if len(pair) > 1 else None)


def _openrouter(model: str, s: AISettings) -> BaseChatModel:
    """A chat model on the configured OpenAI-compatible endpoint (OpenRouter, Groq or Gemini)."""
    from langchain_openai import ChatOpenAI

    base_url, key = endpoint(s)
    return ChatOpenAI(model=model, api_key=key, base_url=base_url,  # type: ignore[arg-type]
                      timeout=60, max_retries=2, temperature=0)


def chat_model(task: str, settings: AISettings | None = None) -> BaseChatModel:
    """The primary model for `task`. Use `structured(task, Schema)` for typed output with a fallback."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        if s.app_env not in ("local", "test", "preview"):
            raise RuntimeError("MODEL_PROVIDER=fake is not allowed in production")
        from hirevine_ai.fake import FakeChatModel

        return FakeChatModel()
    if problem := check(s):
        raise RuntimeError(f"Models aren't configured: {problem}")
    primary, _ = models_for(task, s)
    return _openrouter(primary, s)


# Groq serves JSON-schema output only on some models; gpt-oss in tool-call mode invents tool names.
_GROQ_JSON_SCHEMA = ("openai/gpt-oss", "moonshotai/kimi-k2", "meta-llama/llama-4")


def _method(s: AISettings, model: str = "") -> str:
    if s.structured_method:
        return s.structured_method
    if s.model_provider == "groq" and not model.startswith(_GROQ_JSON_SCHEMA):
        return "function_calling"
    return "json_schema"


def structured[T: BaseModel](task: str, schema: type[T], settings: AISettings | None = None) -> Runnable:
    """Typed output into `schema`, falling back to the task's second model when the first fails."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        return chat_model(task, s).with_structured_output(schema)
    primary, fallback = models_for(task, s)
    runnable = chat_model(task, s).with_structured_output(schema, method=_method(s, primary))  # type: ignore[arg-type]
    if fallback:
        runnable = runnable.with_fallbacks([
            _openrouter(fallback, s).with_structured_output(schema, method=_method(s, fallback)),  # type: ignore[arg-type]
        ])
    return runnable
