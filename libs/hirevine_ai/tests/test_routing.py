"""OpenRouter routing: hosts that honour the schema by default, and only the pinned hosts when asked."""

from hirevine_ai.models import AISettings, _build, _provider


def settings(**kw: object) -> AISettings:
    return AISettings(model_provider="openrouter", openrouter_api_key="k", **kw)  # type: ignore[arg-type]


def test_unpinned_routing_keeps_the_schema_requirement_only() -> None:
    assert _provider(settings()) == {"require_parameters": True}


def test_pinned_hosts_are_ordered_and_never_fall_back() -> None:
    p = _provider(settings(openrouter_providers=" deepinfra, fireworks ,"))
    assert p == {"require_parameters": True, "order": ["deepinfra", "fireworks"], "allow_fallbacks": False}


def test_the_seed_and_routing_reach_the_model() -> None:
    m = _build("openai/gpt-oss-120b", settings(openrouter_providers="deepinfra", model_seed=7), "interview_score")
    assert m.seed == 7  # type: ignore[attr-defined]
    assert m.extra_body["provider"]["order"] == ["deepinfra"]  # type: ignore[attr-defined,index]
