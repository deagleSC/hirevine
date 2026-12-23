import json

import httpx
import pytest
from bridge import SORRY, Dispatch, InterviewApi, SilenceClock

META = json.dumps({"session_id": "s1", "api_url": "https://api.example.com/", "token": "tok"})


def api_with(handler) -> InterviewApi:  # type: ignore[no-untyped-def]
    return InterviewApi(Dispatch.parse(META), httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_dispatch_metadata_must_name_the_session():
    d = Dispatch.parse(META)
    assert d.api_url == "https://api.example.com" and d.session_id == "s1"
    with pytest.raises(ValueError, match="token"):
        Dispatch.parse(json.dumps({"session_id": "s1", "api_url": "x"}))


async def test_turns_carry_the_session_token_and_the_reply_is_spoken():
    seen = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append((req.url.path, req.headers["authorization"], json.loads(req.content)))
        return httpx.Response(200, json={"say": "Next question?", "done": False, "stop": False, "seconds_left": 600})

    reply = await api_with(handler).turn("  I built   the ledger ")
    assert reply.say == "Next question?" and reply.seconds_left == 600
    assert seen == [("/v1/interview/agent/sessions/s1/turns", "Bearer tok", {"text": "I built the ledger"})]


async def test_an_unreachable_service_gets_a_holding_line_and_the_words_are_sent_again():
    calls = {"n": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] <= 2:
            raise httpx.ConnectError("down")
        return httpx.Response(200, json={"say": json.loads(req.content)["text"], "done": False, "stop": False})

    api = api_with(handler)
    assert (await api.turn("first part")).say == SORRY
    assert (await api.turn("second part")).say == "first part second part"


async def test_a_refused_token_tells_the_agent_to_leave():
    reply = await api_with(lambda req: httpx.Response(403, json={"code": "forbidden"})).begin()
    assert reply.stop and reply.say == ""


async def test_a_5xx_is_retried_once():
    calls = {"n": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(502) if calls["n"] == 1 else httpx.Response(200, json={"say": "hi", "done": True})

    reply = await api_with(handler).begin()
    assert reply.say == "hi" and reply.done and calls["n"] == 2


def test_silence_is_mentioned_at_30_seconds_and_closes_at_60():
    c = SilenceClock()
    c.listen(0)
    c.listen(20)  # still the same silence
    assert c.due(29) is None and c.due(30) == "silent"
    c.hold()  # the interviewer says so
    c.listen(38)
    assert c.due(60) is None and c.due(68) == "inactive"


def test_speaking_starts_the_silence_over():
    c = SilenceClock()
    c.listen(0)
    assert c.due(31) == "silent"
    c.spoke()
    c.listen(40)
    assert c.due(69) is None and c.due(70) == "silent"


def test_silence_does_not_run_while_the_interviewer_speaks():
    c = SilenceClock()
    c.listen(0)
    c.hold()
    assert c.due(100) is None
