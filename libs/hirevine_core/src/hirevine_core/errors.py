"""Errors as application/problem+json (RFC 9457) with a stable `code`."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from hirevine_core.telemetry import current_trace_id

log = logging.getLogger("hirevine.errors")

PROBLEM_JSON = "application/problem+json"


class Problem(Exception):
    """Raise to answer with a problem document. `code` is stable and safe to branch on in clients."""

    def __init__(self, status: int, code: str, title: str, detail: str | None = None, **extra: Any) -> None:
        super().__init__(title)
        self.status = status
        self.code = code
        self.title = title
        self.detail = detail
        self.extra = extra

    def to_dict(self, instance: str | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {"type": "about:blank", "status": self.status, "code": self.code, "title": self.title}
        if self.detail:
            body["detail"] = self.detail
        if instance:
            body["instance"] = instance
        if trace_id := current_trace_id():
            body["trace_id"] = trace_id
        body.update(self.extra)
        return body


class ProblemDocument(BaseModel):
    """What every error looks like, for the API document. A code can add its own facts beside these."""

    model_config = ConfigDict(extra="allow", title="Problem")

    type: str
    status: int
    code: str = Field(description="Stable, and safe to branch on")
    title: str = Field(description="Safe to show to a person")
    detail: str | None = None
    instance: str | None = Field(None, description="The path that was called")
    trace_id: str | None = Field(None, description="Finds this request in the logs")


def document_errors(app: FastAPI) -> None:
    """Describe every operation's errors as a problem document, in place of FastAPI's own validation error."""
    generate = app.openapi
    schema = ProblemDocument.model_json_schema()
    ref = {"$ref": "#/components/schemas/Problem"}
    response = {"description": "An error", "content": {PROBLEM_JSON: {"schema": ref}}}

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            doc = generate()
            for item in doc.get("paths", {}).values():
                for operation in item.values():
                    operation["responses"].pop("422", None)
                    operation["responses"]["default"] = response
            schemas = doc.setdefault("components", {}).setdefault("schemas", {})
            for name in ("HTTPValidationError", "ValidationError"):
                schemas.pop(name, None)
            schemas["Problem"] = schema
        assert app.openapi_schema is not None
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]


def problem_response(p: Problem, request: Request | None = None, headers: dict[str, str] | None = None) -> JSONResponse:
    if "retry_after" in p.extra:
        headers = {**(headers or {}), "retry-after": str(p.extra["retry_after"])}
    return JSONResponse(
        p.to_dict(request.url.path if request else None), status_code=p.status, media_type=PROBLEM_JSON, headers=headers
    )


_STATUS_CODES = {400: "bad_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found",
                 405: "method_not_allowed", 409: "conflict", 429: "rate_limited"}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def _problem(request: Request, exc: Problem) -> JSONResponse:
        return problem_response(exc, request)

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _STATUS_CODES.get(exc.status_code, "http_error")
        return problem_response(Problem(exc.status_code, code, str(exc.detail)), request, getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
        return problem_response(Problem(422, "validation_failed", "The request is not valid", errors=errors), request)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        log.exception("unhandled error on %s %s", request.method, request.url.path)
        return problem_response(Problem(500, "internal", "Something went wrong"), request)
