"""Every error is a problem document, and the API document says so."""

import pytest
from fastapi import APIRouter, Query
from fastapi.testclient import TestClient

from hirevine_core.app import create_service_app
from hirevine_core.config import ServiceSettings
from hirevine_core.errors import PROBLEM_JSON, Problem

TRACE = "4bf92f3577b34da6a3ce929d0e0e4736"
router = APIRouter()


@router.get("/numbers")
async def numbers(limit: int = Query(1, ge=1)) -> list[int]:
    return [limit]


@router.get("/busy")
async def busy() -> None:
    raise Problem(429, "rate_limited", "Slow down", retry_after=30)


@router.get("/broken")
async def broken() -> None:
    raise RuntimeError("a private message")


@pytest.fixture
def client():
    app = create_service_app(ServiceSettings(service_name="test"), routers=[router])
    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize(("path", "status", "code"), [
    ("/numbers?limit=0", 422, "validation_failed"), ("/nowhere", 404, "not_found"),
    ("/busy", 429, "rate_limited"), ("/broken", 500, "internal")])
def test_errors_share_one_shape_and_carry_the_trace(client, path, status, code):
    r = client.get(path, headers={"traceparent": f"00-{TRACE}-00f067aa0ba902b7-01"})
    body = r.json()
    assert r.headers["content-type"] == PROBLEM_JSON and "private" not in r.text
    assert (r.status_code, body["status"], body["code"], body["trace_id"]) == (status, status, code, TRACE)


def test_a_rate_limit_says_when_to_try_again(client):
    r = client.get("/busy")
    assert r.headers["retry-after"] == "30" and r.json()["retry_after"] == 30


def test_the_api_document_describes_our_errors(client):
    doc = client.get("/openapi.json").json()
    for path in ("/numbers", "/busy"):
        responses = doc["paths"][path]["get"]["responses"]
        assert set(responses) == {"200", "default"}
        assert responses["default"]["content"] == {PROBLEM_JSON: {"schema": {"$ref": "#/components/schemas/Problem"}}}
    assert set(doc["components"]["schemas"]) == {"Problem"}
