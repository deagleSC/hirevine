"""`Idempotency-Key` on commands: a retried POST gets the first response instead of running twice.

Keys are scoped by the caller (a hash of the Authorization header) and stored with the response for
24 hours in the service's own `idempotency_keys` table. A retry with a different body is refused, and
a retry that arrives while the first request is still running gets 409. Streaming routes are excluded
(the service passes their path patterns), since their responses can't be stored and replayed.
"""

from __future__ import annotations

import fnmatch
import hashlib
import json
import logging
from collections.abc import Iterable

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from hirevine_core.db import Database
from hirevine_core.errors import Problem, problem_response

log = logging.getLogger("hirevine.idempotency")
HEADER = "idempotency-key"
_REPLAY_HEADERS = ("content-type", "location")


class IdempotencyMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, db: Database, exclude: Iterable[str] = ()) -> None:  # type: ignore[no-untyped-def]
        super().__init__(app)
        self.db = db
        self.exclude = tuple(exclude)

    def _excluded(self, path: str) -> bool:
        """Prefixes, or glob patterns with `*` for paths with IDs in them (such as streaming routes)."""
        return any(fnmatch.fnmatchcase(path, e) if "*" in e else path.startswith(e) for e in self.exclude)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        key = request.headers.get(HEADER)
        if request.method != "POST" or not key or self._excluded(request.url.path):
            return await call_next(request)
        if len(key) > 200:
            return problem_response(Problem(400, "bad_idempotency_key", "Idempotency-Key is too long"), request)
        body = await request.body()
        scope = hashlib.sha256(request.headers.get("authorization", "").encode()).hexdigest()
        fingerprint = hashlib.sha256(f"{request.method} {request.url.path}\n".encode() + body).hexdigest()

        async with self.db.transaction() as tx:
            claimed = await tx.fetch_one(
                "insert into idempotency_keys (scope, key, fingerprint) values (:s, :k, :f) "
                "on conflict (scope, key) do update set scope = excluded.scope "
                "where idempotency_keys.created_at < now() - interval '24 hours' returning key",
                {"s": scope, "k": key, "f": fingerprint},
            )
            existing = None if claimed else await tx.fetch_one(
                "select fingerprint, status, response_headers, response_body from idempotency_keys "
                "where scope = :s and key = :k", {"s": scope, "k": key})
            if claimed:
                # A reused expired key starts over.
                await tx.execute(
                    "update idempotency_keys set fingerprint = :f, status = null, response_headers = null, "
                    "response_body = null, created_at = now() where scope = :s and key = :k",
                    {"s": scope, "k": key, "f": fingerprint})

        if existing is not None:
            if existing["fingerprint"] != fingerprint:
                return problem_response(Problem(422, "idempotency_key_reused",
                                                "This Idempotency-Key was used for a different request"), request)
            if existing["status"] is None:
                return problem_response(Problem(409, "request_in_progress",
                                                "The first request with this key is still running"), request)
            headers = dict(json.loads(existing["response_headers"] or "{}")) | {"idempotent-replayed": "true"}
            return Response(existing["response_body"], status_code=existing["status"], headers=headers)

        response = await call_next(request)
        chunks = [chunk async for chunk in response.body_iterator]  # type: ignore[attr-defined]
        raw = b"".join(c if isinstance(c, bytes) else c.encode() for c in chunks)
        async with self.db.transaction() as tx:
            if response.status_code >= 500:
                # Let the client retry a server failure.
                await tx.execute("delete from idempotency_keys where scope = :s and key = :k", {"s": scope, "k": key})
            else:
                kept = {h: v for h, v in response.headers.items() if h in _REPLAY_HEADERS}
                await tx.execute(
                    "update idempotency_keys set status = :st, response_headers = :h, response_body = :b "
                    "where scope = :s and key = :k",
                    {"st": response.status_code, "h": json.dumps(kept), "b": raw, "s": scope, "k": key})
        return Response(raw, status_code=response.status_code, headers=dict(response.headers),
                        media_type=response.media_type)
