"""Calls between services: a sleeping service gets time to wake, and a slow call is never sent twice."""

from collections.abc import Callable

import httpx
import pytest

from hirevine_core import auth, http
from hirevine_core.config import ServiceSettings

SLOWEST_WAKE_S = 10


@pytest.fixture
def answer(monkeypatch):
    """Replaces the network with `reply`, and returns the list of requests it saw."""
    seen: list[httpx.Request] = []
    client = httpx.AsyncClient

    def use(reply: Callable[[int], httpx.Response]) -> list[httpx.Request]:
        def handler(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            return reply(len(seen))

        monkeypatch.setattr(http.httpx, "AsyncClient",
                            lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
        return seen

    monkeypatch.setattr(http, "issue_service_token", lambda settings, service: "token")
    return use


async def call() -> httpx.Response:
    return await http.call_internal(ServiceSettings(service_name="admin"), "plan", "http://plan", "POST", "/internal/x")


async def test_a_sleeping_service_has_time_to_wake(answer):
    seen = answer(lambda n: httpx.Response(200))
    assert (await call()).status_code == 200
    assert seen[0].extensions["timeout"]["read"] > SLOWEST_WAKE_S
    assert auth.JWKS_TIMEOUT.read is not None and auth.JWKS_TIMEOUT.read >= SLOWEST_WAKE_S


async def test_a_call_that_ran_out_of_time_is_not_sent_again(answer):
    def slow(n: int) -> httpx.Response:
        raise httpx.ReadTimeout("slow")

    seen = answer(slow)
    with pytest.raises(httpx.ReadTimeout):
        await call()
    assert len(seen) == 1


async def test_a_failed_connection_is_tried_once_more(answer):
    def refused_then_ok(n: int) -> httpx.Response:
        if n == 1:
            raise httpx.ConnectError("refused")
        return httpx.Response(200)

    assert (await _status(answer, refused_then_ok)) == (200, 2)


async def test_a_server_error_is_tried_once_more(answer):
    assert (await _status(answer, lambda n: httpx.Response(500 if n == 1 else 200))) == (200, 2)


async def _status(answer, reply) -> tuple[int, int]:
    seen = answer(reply)
    return (await call()).status_code, len(seen)
