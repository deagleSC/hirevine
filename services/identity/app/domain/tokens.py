"""Access tokens (EdDSA JWTs, 15 minutes) and opaque refresh tokens (stored hashed, rotated on use)."""

from __future__ import annotations

import hashlib
import json
import secrets
import time
import uuid
from functools import cached_property

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from jwt.algorithms import OKPAlgorithm

from hirevine_core.auth import Principal

from app.config import Settings


class Signer:
    def __init__(self, settings: Settings) -> None:
        if not settings.identity_jwt_private_key:
            raise RuntimeError("IDENTITY_JWT_PRIVATE_KEY is not set (run `pnpm setup:env` for local keys)")
        self.settings = settings
        key = serialization.load_pem_private_key(settings.identity_jwt_private_key.encode(), password=None)
        if not isinstance(key, Ed25519PrivateKey):
            raise RuntimeError("IDENTITY_JWT_PRIVATE_KEY must be an Ed25519 key")
        self.key = key

    @cached_property
    def jwks(self) -> dict[str, list[dict[str, str]]]:
        def jwk(public_key: object, kid: str) -> dict[str, str]:
            return json.loads(OKPAlgorithm.to_jwk(public_key)) | {"kid": kid, "alg": "EdDSA", "use": "sig"}  # type: ignore[arg-type]

        keys = [jwk(self.key.public_key(), self.settings.identity_jwt_kid)]
        for kid, pem in json.loads(self.settings.identity_jwt_previous_keys or "{}").items():
            keys.append(jwk(serialization.load_pem_public_key(pem.encode()), kid))
        return {"keys": keys}

    def access_token(self, p: Principal) -> str:
        now = int(time.time())
        return jwt.encode(
            {"iss": self.settings.jwt_issuer, "aud": self.settings.jwt_audience, "sub": str(p.user_id),
             "role": p.role, "workspace_id": str(p.workspace_id) if p.workspace_id else None,
             "iat": now, "exp": now + self.settings.access_token_ttl_seconds, "typ": "access",
             "jti": uuid.uuid4().hex},
            self.key, algorithm="EdDSA", headers={"kid": self.settings.identity_jwt_kid},
        )


def new_refresh_token() -> tuple[str, str]:
    """Returns (token for the cookie, sha256 hash for the database). Password reset links use the same kind."""
    token = secrets.token_urlsafe(32)
    return token, hash_refresh_token(token)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
