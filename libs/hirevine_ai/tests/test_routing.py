"""OpenRouter routing: hosts that honour the schema by default, and only the pinned hosts when asked."""

import asyncio

import httpx
import pytest
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableLambda
from pydantic import BaseModel

from hirevine_ai import models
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


class Answer(BaseModel):
    text: str


def test_the_model_is_shown_the_schema_it_has_to_fill() -> None:
    """Many hosts hold the answer to the schema without showing it to the model."""
    system, human = models._show_schema(Answer).invoke([SystemMessage("Be brief."), HumanMessage("hi")])
    assert system.content.startswith("Be brief.\n\n") and '"text":{"title":"Text","type":"string"}' in system.content
    assert human.content == "hi"
    alone, human = models._show_schema(Answer).invoke([HumanMessage("hi")])
    assert '"text"' in alone.content and human.content == "hi"


def test_an_attempt_that_hangs_is_cut_off_and_tried_again(monkeypatch: pytest.MonkeyPatch) -> None:
    """A host that keeps the connection alive without answering never trips the read timeout."""
    asked: list[str] = []

    async def answer(model: str) -> Answer:
        asked.append(model)
        if len(asked) == 1:
            await asyncio.sleep(60)
        return Answer(text=model)

    monkeypatch.setattr(models, "_build", lambda model, s, task="": model)
    monkeypatch.setattr(models, "_typed", lambda model, schema, s: RunnableLambda(
        lambda _: None, afunc=lambda _: answer(model)))
    run = models.structured("t", Answer, settings(model_default="a,b", attempt_deadline_s=0.05))
    assert asyncio.run(run.ainvoke("hi")) == Answer(text="a")
    assert asked == ["a", "a"]


def test_when_every_attempt_hangs_the_call_fails_instead_of_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(models, "_build", lambda model, s, task="": model)
    monkeypatch.setattr(models, "_typed", lambda model, schema, s: RunnableLambda(
        lambda _: None, afunc=lambda _: asyncio.sleep(60)))
    run = models.structured("t", Answer, settings(attempt_deadline_s=0.05))
    with pytest.raises(TimeoutError):
        asyncio.run(run.ainvoke("hi"))


@pytest.mark.parametrize(("key", "expected"), [
    ({"limit": None, "limit_remaining": None, "usage_monthly": 1.5}, {"used": 1.5, "limit": None}),
    ({"limit": 10, "limit_remaining": 7.75, "usage_monthly": 40}, {"used": 2.25, "limit": 10}),
])
@pytest.mark.parametrize(("status", "credit"), [
    (200, {"credit": 5.04, "credit_limit": 5}), (403, {"credit": None, "credit_limit": None})])
def test_what_the_key_and_the_account_have_spent(monkeypatch: pytest.MonkeyPatch, key: dict, expected: dict,
                                                 status: int, credit: dict) -> None:
    async def get(self: httpx.AsyncClient, url: str, headers: dict) -> httpx.Response:
        assert headers == {"authorization": "Bearer k"}
        request = httpx.Request("GET", url)
        if url == "https://openrouter.ai/api/v1/credits":
            return httpx.Response(status, json={"data": {"total_credits": 5, "total_usage": 5.04}}, request=request)
        assert url == "https://openrouter.ai/api/v1/key"
        return httpx.Response(200, json={"data": key}, request=request)

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    assert asyncio.run(models.account(settings())) == expected | credit
    assert asyncio.run(models.account(AISettings(model_provider="fake"))) == {}


def test_a_task_a_person_waits_for_gives_up_on_a_stuck_first_attempt_sooner(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[float] = []

    def deadline(run: object, seconds: float) -> RunnableLambda:
        seen.append(seconds)
        return RunnableLambda(lambda _: None)

    monkeypatch.setattr(models, "_with_deadline", deadline)
    models.structured("t", Answer, settings(model_default="a,b", attempt_deadline_s=50), deadline_s=15)
    models.structured("t", Answer, settings(model_default="a,b", attempt_deadline_s=50))
    assert seen == [15, 30, 50, 50, 50, 50]
