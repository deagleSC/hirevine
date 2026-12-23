"""Access tokens (issued by identity, checked in every service) and service-to-service tokens.

Access JWTs are EdDSA (Ed25519) signed by the identity service and verified against its JWKS. Role and
workspace come only from the token, never from client input. Service JWTs are signed by the calling
service with its own key and accepted only from callers listed in SERVICE_TRUSTED_KEYS.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any, Literal

import httpx
import jwt
from fastapi import Depends, Request
from jwt import PyJWK

from hirevine_core.config import ServiceSettings
from hirevine_core.errors import Problem
from hirevine_core.logging import workspace_var

Role = Literal["manager", "candidate", "admin"]
ACCESS_TOKEN_TTL = 15 * 60
SERVICE_TOKEN_TTL = 60
JWKS_TIMEOUT = httpx.Timeout(10.0, connect=5.0)  # identity may have to wake up first
JWKS_CACHE_SECONDS = 300


@dataclass(frozen=True)
class Principal:
    """The signed-in user a request acts for."""

    user_id: uuid.UUID
    role: Role
    workspace_id: uuid.UUID | None

    def claims(self) -> dict[str, Any]:
        """The claims set on the database session for row-level security."""
        return {"sub": str(self.user_id), "role": self.role,
                "workspace_id": str(self.workspace_id) if self.workspace_id else None}


class JwksCache:
    """Fetches and caches the identity service's JWKS, refetching on an unknown key ID."""

    def __init__(self, url: str = "", inline: str = "") -> None:
        self.url = url
        self.inline = inline
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at = 0.0

    def _load(self, data: dict[str, Any]) -> None:
        self._keys = {k["kid"]: PyJWK.from_dict(k) for k in data.get("keys", [])}
        self._fetched_at = time.monotonic()

    async def key(self, kid: str) -> PyJWK:
        stale = time.monotonic() - self._fetched_at > JWKS_CACHE_SECONDS
        if kid not in self._keys or stale:
            if self.inline:
                self._load(json.loads(self.inline))
            elif self.url:
                async with httpx.AsyncClient(timeout=JWKS_TIMEOUT) as client:
                    for attempt in range(2):
                        try:
                            resp = await client.get(self.url)
                            resp.raise_for_status()
                            self._load(resp.json())
                            break
                        except httpx.HTTPError:
                            if attempt == 1:
                                raise Problem(503, "jwks_unavailable", "Could not reach the identity service") from None
        if kid not in self._keys:
            raise Problem(401, "invalid_token", "The access token is not valid")
        return self._keys[kid]


class AccessTokenVerifier:
    def __init__(self, settings: ServiceSettings, jwks: JwksCache | None = None) -> None:
        self.settings = settings
        self.jwks = jwks or JwksCache(settings.jwks_url, settings.jwks_json)

    async def verify(self, token: str) -> Principal:
        try:
            header = jwt.get_unverified_header(token)
            key = await self.jwks.key(str(header.get("kid", "")))
            claims = jwt.decode(
                token, key=key, algorithms=["EdDSA"], audience=self.settings.jwt_audience,
                issuer=self.settings.jwt_issuer, options={"require": ["exp", "iat", "sub", "role"]},
            )
        except Problem:
            raise
        except jwt.ExpiredSignatureError:
            raise Problem(401, "token_expired", "The access token has expired") from None
        except jwt.PyJWTError:
            raise Problem(401, "invalid_token", "The access token is not valid") from None
        if claims.get("typ") != "access" or claims["role"] not in ("manager", "candidate", "admin"):
            raise Problem(401, "invalid_token", "The access token is not valid")
        ws = claims.get("workspace_id")
        return Principal(uuid.UUID(claims["sub"]), claims["role"], uuid.UUID(ws) if ws else None)


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise Problem(401, "unauthenticated", "Sign in to continue")
    return token


async def current_principal(request: Request) -> Principal:
    verifier: AccessTokenVerifier = request.app.state.verifier
    principal = await verifier.verify(_bearer(request))
    if principal.workspace_id:
        workspace_var.set(str(principal.workspace_id))
    request.state.principal = principal
    return principal


CurrentPrincipal = Annotated[Principal, Depends(current_principal)]


def require_role(*roles: Role):
    async def dep(principal: CurrentPrincipal) -> Principal:
        if principal.role not in roles:
            raise Problem(403, "forbidden", "Your account can't do this")
        return principal

    return Depends(dep)


# ---- service-to-service tokens -----------------------------------------------------------------


def issue_service_token(settings: ServiceSettings, audience: str) -> str:
    """A 60-second token proving this service is the caller. Used for /internal routes."""
    if not settings.service_signing_key:
        raise RuntimeError("SERVICE_SIGNING_KEY is not set")
    now = int(time.time())
    return jwt.encode(
        {"iss": settings.service_name, "sub": settings.service_name, "aud": f"svc:{audience}", "iat": now,
         "exp": now + SERVICE_TOKEN_TTL, "typ": "service", "jti": uuid.uuid4().hex},
        settings.service_signing_key, algorithm="EdDSA",
    )


@lru_cache(maxsize=8)
def _trusted(raw: str) -> dict[str, str]:
    return dict(json.loads(raw or "{}"))


def require_service(*callers: str):
    """Dependency for /internal routes: only the named services, with a valid service token."""

    async def dep(request: Request) -> str:
        settings: ServiceSettings = request.app.state.settings
        token = _bearer(request)
        try:
            caller = str(jwt.decode(token, options={"verify_signature": False})["iss"])
            if caller not in callers:
                raise Problem(403, "forbidden", "This caller may not use this route")
            key = _trusted(settings.service_trusted_keys).get(caller)
            if not key:
                raise Problem(403, "forbidden", "This caller is not trusted")
            jwt.decode(token, key, algorithms=["EdDSA"], audience=f"svc:{settings.service_name}", issuer=caller,
                       options={"require": ["exp", "iat"]})
        except Problem:
            raise
        except (jwt.PyJWTError, KeyError):
            raise Problem(401, "invalid_token", "The service token is not valid") from None
        return caller

    return Depends(dep)
