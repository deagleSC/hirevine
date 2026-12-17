"""Ed25519 keys and access tokens for tests, signed the same way identity signs them."""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from jwt.algorithms import OKPAlgorithm


@dataclass(frozen=True)
class KeyPair:
    kid: str
    private_pem: str
    public_pem: str

    @property
    def jwks(self) -> str:
        pub = serialization.load_pem_public_key(self.public_pem.encode())
        jwk = json.loads(OKPAlgorithm.to_jwk(pub))  # type: ignore[arg-type]
        return json.dumps({"keys": [jwk | {"kid": self.kid, "alg": "EdDSA", "use": "sig"}]})


def new_keypair(kid: str | None = None) -> KeyPair:
    key = Ed25519PrivateKey.generate()
    private_pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                    serialization.NoEncryption()).decode()
    public_pem = key.public_key().public_bytes(serialization.Encoding.PEM,
                                               serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    return KeyPair(kid or uuid.uuid4().hex[:16], private_pem, public_pem)


def access_token(keys: KeyPair, *, user_id: uuid.UUID, role: str, workspace_id: uuid.UUID | None = None,
                 ttl: int = 900, issuer: str = "hirevine-identity", audience: str = "hirevine") -> str:
    now = int(time.time())
    return jwt.encode(
        {"iss": issuer, "aud": audience, "sub": str(user_id), "role": role,
         "workspace_id": str(workspace_id) if workspace_id else None, "iat": now, "exp": now + ttl,
         "typ": "access", "jti": uuid.uuid4().hex},
        keys.private_pem, algorithm="EdDSA", headers={"kid": keys.kid},
    )
