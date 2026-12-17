import asyncio

import pytest
from pydantic import BaseModel

from hirevine_ai.fake import FakeChatModel
from hirevine_ai.models import AISettings, chat_model, models_for, structured
from hirevine_ai.tools import ToolRegistry


class Verdict(BaseModel):
    score: int
    reason: str
    tags: list[str]


class EchoIn(BaseModel):
    text: str


class EchoOut(BaseModel):
    text: str


@pytest.fixture(autouse=True)
def _reset_fake():
    FakeChatModel.reset()
    yield
    FakeChatModel.reset()


def test_fake_model_builds_valid_output_from_schema():
    out = structured("screening", Verdict, AISettings(model_provider="fake", app_env="test")).invoke("hi")
    assert isinstance(out, Verdict)
    assert out.tags == ["fake"]


def test_fake_model_uses_scripted_answers_in_order():
    FakeChatModel.script(Verdict, {"score": 9}, {"score": 3})
    run = structured("screening", Verdict, AISettings(model_provider="fake", app_env="test"))
    assert [run.invoke("a").score, run.invoke("b").score, run.invoke("c").score] == [9, 3, 1]


def test_fake_model_is_refused_in_production():
    with pytest.raises(RuntimeError):
        chat_model("screening", AISettings(model_provider="fake", app_env="production"))


def test_models_for_uses_overrides_and_default():
    s = AISettings(model_default="a,b", model_overrides={"report": "c"})
    assert models_for("screening", s) == ("a", "b")
    assert models_for("report", s) == ("c", None)


def test_tool_registry_allowlist_and_mcp_shape():
    reg = ToolRegistry()

    @reg.tool(name="echo", title="Echo", description="Echoes text", input=EchoIn, output=EchoOut)
    async def echo(args: EchoIn) -> EchoOut:
        return EchoOut(text=args.text)

    @reg.tool(name="wipe", title="Wipe", description="Deletes", input=EchoIn, output=EchoOut,
              read_only=False, destructive=True)
    async def wipe(args: EchoIn) -> EchoOut:
        return EchoOut(text="")

    defn = echo.mcp_definition()
    assert defn["name"] == "echo"
    assert defn["inputSchema"]["properties"]["text"]["type"] == "string"
    assert wipe.mcp_definition()["annotations"] == {"readOnlyHint": False, "destructiveHint": True}

    allowed = reg.allow(["echo"])
    assert asyncio.run(allowed.call("echo", {"text": "hi"})).text == "hi"
    with pytest.raises(PermissionError):
        asyncio.run(allowed.call("wipe", {"text": "x"}))
    with pytest.raises(KeyError):
        reg.allow(["missing"])
    with pytest.raises(ValueError):
        reg.tool(name="echo", title="", description="", input=EchoIn, output=EchoOut)(echo.fn)


def test_provider_endpoints_and_checks():
    from hirevine_ai.models import _method, check, endpoint

    groq = AISettings(model_provider="groq", groq_api_key="k", model_default="llama-a,llama-b", app_env="test")
    assert endpoint(groq) == ("https://api.groq.com/openai/v1", "k")
    assert check(groq) is None
    assert _method(groq, "llama-3.3-70b-versatile") == "function_calling"
    assert _method(groq, "openai/gpt-oss-120b") == "json_schema"

    gemini = AISettings(model_provider="gemini", gemini_api_key="", app_env="test")
    assert check(gemini) == "GEMINI_API_KEY is not set"
    with pytest.raises(RuntimeError, match="Models aren't configured"):
        chat_model("screening", gemini)

    stale = AISettings(model_provider="gemini", gemini_api_key="k", app_env="test")
    assert "OpenRouter" in (check(stale) or "")
    assert _method(AISettings(model_provider="gemini", structured_method="json_mode", app_env="test")) == "json_mode"
