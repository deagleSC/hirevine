"""The model factory: one primary and one fallback model per task, for any provider LangChain supports.

MODEL_PROVIDER picks the provider and nothing else in the code is provider-specific:
- openrouter: OpenRouter's OpenAI-compatible API (OPENROUTER_API_KEY).
- openai: any OpenAI-compatible endpoint, such as OpenAI, Groq, Together, vLLM, Ollama or LiteLLM
  (MODEL_BASE_URL and MODEL_API_KEY).
- anything LangChain's init_chat_model knows, for example anthropic, google_genai (Gemini), bedrock_converse
  (AWS Bedrock), groq, mistralai, ollama. These read their own credentials (ANTHROPIC_API_KEY, GOOGLE_API_KEY,
  the AWS credential chain, ...) and need their integration package installed (see PROVIDER_PACKAGES).
- fake: the schema-driven fake model for tests and e2e.
MODEL_DEFAULT is "primary,fallback" model ids for that provider; MODEL_OVERRIDES sets a pair per task."""

from __future__ import annotations

import asyncio
import json
from functools import lru_cache
from typing import TYPE_CHECKING, Any

import httpx
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict

if TYPE_CHECKING:
    from langchain_core.language_models import BaseChatModel
    from langchain_core.runnables import Runnable

# LangChain integration package for each provider, named in the error when it isn't installed.
PROVIDER_PACKAGES = {
    "anthropic": "langchain-anthropic", "google_genai": "langchain-google-genai",
    "google_vertexai": "langchain-google-vertexai", "bedrock_converse": "langchain-aws",
    "bedrock": "langchain-aws", "groq": "langchain-groq", "mistralai": "langchain-mistralai",
    "ollama": "langchain-ollama", "cohere": "langchain-cohere", "fireworks": "langchain-fireworks",
    "together": "langchain-together", "deepseek": "langchain-deepseek", "xai": "langchain-xai",
}
OPENAI_COMPATIBLE = ("openrouter", "openai")


class AISettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../../.env"), extra="ignore", frozen=True)

    model_provider: str = "fake"
    # task -> "primary,fallback" model IDs; tasks without an entry use the default pair.
    model_default: str = "openai/gpt-oss-20b,openai/gpt-oss-120b"
    model_overrides: dict[str, str] = {}
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    # Comma-separated OpenRouter hosts to use, in order (OPENROUTER_PROVIDERS=deepinfra,fireworks). A model such
    # as gpt-oss-120b is served by many hosts that round differently, so unpinned runs of the same prompt can
    # differ. When set, OpenRouter never falls back to another host: a host outage fails the call, and the
    # task's second model (or a person) takes over.
    openrouter_providers: str = ""
    # Sent as `seed` to hosts that honour it, for more repeatable answers. Empty leaves it to the host.
    model_seed: int | None = None
    # For MODEL_PROVIDER=openai: any OpenAI-compatible endpoint.
    model_base_url: str = ""
    model_api_key: str = ""
    max_output_tokens: int = 4096
    request_timeout_s: int = 45
    # The longest one attempt may take in all. request_timeout_s only limits the silence between two reads, and
    # OpenRouter answers 200 at once and then keeps the connection alive, so a stuck host never trips it. Three
    # attempts have to fit in an event handler's 280 seconds.
    attempt_deadline_s: float = 75
    # How typed output is requested. Empty picks the provider's best: JSON schema for OpenAI-compatible
    # endpoints, the provider's own default (tool use or native schema) for the rest.
    structured_method: str = ""
    # Some providers reject strict JSON schemas; set STRUCTURED_STRICT=false for those.
    structured_strict: bool = True
    app_env: str = "local"
    # Reuse a model's typed answer for exactly the same task, models, schema and prompt (hirevine_ai.cache).
    # Never used with the fake provider, whose answers tests script call by call.
    llm_cache: bool = True


@lru_cache(maxsize=1)
def ai_settings() -> AISettings:
    return AISettings()


def models_for(task: str, settings: AISettings | None = None) -> tuple[str, str | None]:
    s = settings or ai_settings()
    pair = [m.strip() for m in (s.model_overrides.get(task) or s.model_default).split(",") if m.strip()]
    return pair[0], (pair[1] if len(pair) > 1 else None)


def check(s: AISettings) -> str | None:
    """Why the provider can't be used yet, in words a person can act on, or None."""
    p = s.model_provider
    if p == "fake":
        return None
    if p == "openrouter" and not s.openrouter_api_key:
        return "OPENROUTER_API_KEY is not set"
    if p == "openai" and not s.model_base_url and not s.model_api_key:
        return "set MODEL_API_KEY (and MODEL_BASE_URL for a non-OpenAI endpoint)"
    return None


async def account(settings: AISettings | None = None) -> dict[str, float | None]:
    """What this service's OpenRouter key has spent, in US dollars, and its limit when it has one, and how much of the
    account's bought credit is used. A key can be far under its limit while the account is empty, and then every call
    fails. Empty for any other provider. The key itself never leaves the service that uses it."""
    s = settings or ai_settings()
    if s.model_provider != "openrouter" or not s.openrouter_api_key:
        return {}
    async with httpx.AsyncClient(timeout=8) as client:
        headers = {"authorization": f"Bearer {s.openrouter_api_key}"}
        resp, bought = await asyncio.gather(*(client.get(f"{s.openrouter_base_url}/{path}", headers=headers)
                                              for path in ("key", "credits")))
    resp.raise_for_status()
    key = resp.json()["data"]
    credit = bought.json()["data"] if bought.is_success else {}  # some keys may not ask about the account
    account = {"credit": credit.get("total_usage"), "credit_limit": credit.get("total_credits")}
    if key.get("limit") is None:
        return {"used": key["usage_monthly"], "limit": None, **account}
    # A limit may start again every day, week or month: what is left says how much of it is used.
    return {"used": round(key["limit"] - key["limit_remaining"], 4), "limit": key["limit"], **account}


def _provider(s: AISettings) -> dict[str, object]:
    """OpenRouter's routing preferences: hosts that honour the JSON schema, and optionally only the pinned ones."""
    hosts = [h.strip() for h in s.openrouter_providers.split(",") if h.strip()]
    pref: dict[str, object] = {"require_parameters": True}
    if hosts:
        pref |= {"order": hosts, "allow_fallbacks": False}
    return pref


def _build(model: str, s: AISettings, task: str = "") -> BaseChatModel:
    """One chat model. Its callback meters every call for the daily budgets (hirevine_ai.usage)."""
    from hirevine_ai.usage_callback import UsageCallback

    p = s.model_provider
    callbacks = [UsageCallback(task, model)]
    if p in OPENAI_COMPATIBLE:
        from langchain_openai import ChatOpenAI

        openrouter = p == "openrouter"
        return ChatOpenAI(  # type: ignore[arg-type]
            model=model, timeout=s.request_timeout_s, max_retries=1, temperature=0, callbacks=callbacks,
            max_completion_tokens=s.max_output_tokens,
            api_key=s.openrouter_api_key if openrouter else (s.model_api_key or None),
            base_url=s.openrouter_base_url if openrouter else (s.model_base_url or None),
            seed=s.model_seed,
            # require_parameters: only route to hosts that honour response_format, so the JSON schema is
            # enforced instead of treated as a hint.
            extra_body={"provider": _provider(s)} if openrouter else None)
    from langchain.chat_models import init_chat_model

    try:
        return init_chat_model(model, model_provider=p, temperature=0, max_tokens=s.max_output_tokens,
                               callbacks=callbacks)
    except ImportError as exc:
        pkg = PROVIDER_PACKAGES.get(p, f"the LangChain package for '{p}'")
        raise RuntimeError(f"MODEL_PROVIDER={p} needs {pkg}: run `uv add {pkg}` (or `uv pip install {pkg}`)") from exc


def chat_model(task: str, settings: AISettings | None = None) -> BaseChatModel:
    """The primary model for `task`. Use `structured(task, Schema)` for typed output with a fallback."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        if s.app_env not in ("local", "test", "preview"):
            raise RuntimeError("MODEL_PROVIDER=fake is not allowed in production")
        from hirevine_ai.fake import FakeChatModel

        return FakeChatModel(task=task)
    if problem := check(s):
        raise RuntimeError(f"Models aren't configured: {problem}")
    primary, _ = models_for(task, s)
    return _build(primary, s, task)


def _show_schema(schema: type[BaseModel]) -> Runnable:
    """Adds the JSON schema to the system message. Every OpenRouter host holds the answer to the schema's shape,
    but many never show it to the model, which then picks between labels it can't see the meaning of: the same
    prompt got 18 of 18 right on some hosts and 5 of 18 on others until the schema was in it."""
    from langchain_core.messages import SystemMessage
    from langchain_core.runnables import RunnableLambda

    note = ("Answer with one JSON object that follows this schema:\n"
            + json.dumps(schema.model_json_schema(), separators=(",", ":"), ensure_ascii=False))

    def add(messages: Any) -> Any:
        first, *rest = messages
        if isinstance(first, SystemMessage) and isinstance(first.content, str):
            return [SystemMessage(f"{first.content}\n\n{note}"), *rest]
        return [SystemMessage(note), *messages]

    return RunnableLambda(add)


def _typed(model: BaseChatModel, schema: type[BaseModel], s: AISettings) -> Runnable:
    method = s.structured_method or ("json_schema" if s.model_provider in OPENAI_COMPATIBLE else "")
    if not method:
        return model.with_structured_output(schema)
    kwargs = {"strict": s.structured_strict} if method == "json_schema" else {}
    typed = model.with_structured_output(schema, method=method, **kwargs)  # type: ignore[arg-type]
    return _show_schema(schema) | typed


def _with_deadline(run: Runnable, seconds: float) -> Runnable:
    """`run`, failing with TimeoutError when one attempt takes longer than `seconds` from start to finish."""
    from langchain_core.runnables import RunnableLambda

    async def attempt(messages: Any) -> Any:
        async with asyncio.timeout(seconds):
            return await run.ainvoke(messages)

    return RunnableLambda(run.invoke, afunc=attempt)


def structured[T: BaseModel](task: str, schema: type[T], settings: AISettings | None = None,
                               deadline_s: float | None = None) -> Runnable:
    """Typed output into `schema`. A failed call (bad shape, cut off, timed out) is tried once more on
    the same model, then on the task's second model. `deadline_s` gives up on a stuck first
    attempt sooner than ATTEMPT_DEADLINE_S, for work a person is waiting for; each later attempt gets twice as long."""
    s = settings or ai_settings()
    if s.model_provider == "fake":
        return chat_model(task, s).with_structured_output(schema)
    if problem := check(s):
        raise RuntimeError(f"Models aren't configured: {problem}")
    primary, fallback = models_for(task, s)
    models = [primary, primary] + ([fallback] if fallback else [])
    first = deadline_s or s.attempt_deadline_s
    runs = [_with_deadline(_typed(_build(m, s, task), schema, s), min(first * 2**i, s.attempt_deadline_s))
            for i, m in enumerate(models)]
    return runs[0].with_fallbacks(runs[1:])
