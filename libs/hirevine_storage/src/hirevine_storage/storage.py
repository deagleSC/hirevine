from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, Protocol

import httpx
from pydantic_settings import BaseSettings, SettingsConfigDict

UPLOAD_TTL_SECONDS = 15 * 60
_KEY = re.compile(r"^[a-z0-9][a-z0-9/_.-]{0,250}$")


class ObjectNotFound(LookupError):
    pass


class UploadRejected(ValueError):
    """A local upload whose token is invalid or expired, or whose body is too large."""


@dataclass(frozen=True)
class UploadTarget:
    """Where and how the browser sends the file."""

    url: str
    method: Literal["PUT", "POST"] = "PUT"
    headers: dict[str, str] = field(default_factory=dict)
    expires_in: int = UPLOAD_TTL_SECONDS


class Storage(Protocol):
    async def upload_target(self, key: str, content_type: str, max_bytes: int) -> UploadTarget: ...
    async def get(self, key: str) -> bytes: ...
    async def delete(self, key: str) -> None: ...


def check_key(key: str) -> str:
    if not _KEY.match(key) or ".." in key:
        raise ValueError(f"bad storage key {key!r}")
    return key


class StorageSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../../.env"), extra="ignore", frozen=True)

    storage_backend: Literal["local", "supabase"] = "local"
    storage_bucket: str = "resumes"
    # local: the folder files go in, the origin the browser reaches the upload route through (empty: a
    # path on the app's own origin, which the dev server forwards to the gateway), and the secret upload
    # tokens are signed with.
    storage_local_dir: str = ".storage"
    storage_public_url: str = ""
    storage_signing_secret: str = ""
    # supabase
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    app_env: str = "local"


class LocalStorage:
    """A folder on disk. Upload tokens are HMAC-signed: key, size cap and expiry."""

    def __init__(self, root: str | Path, public_url: str, upload_path: str, secret: str) -> None:
        self.root = Path(root).resolve()
        self.public_url = public_url.rstrip("/")
        self.upload_path = upload_path.rstrip("/")
        self.secret = (secret or secrets.token_hex(32)).encode()

    def _sign(self, payload: bytes) -> str:
        return base64.urlsafe_b64encode(hmac.new(self.secret, payload, hashlib.sha256).digest()).decode().rstrip("=")

    def token(self, key: str, max_bytes: int, ttl: int = UPLOAD_TTL_SECONDS) -> str:
        body = json.dumps({"k": check_key(key), "m": max_bytes, "e": int(time.time()) + ttl}, separators=(",", ":"))
        payload = base64.urlsafe_b64encode(body.encode()).decode().rstrip("=")
        return f"{payload}.{self._sign(payload.encode())}"

    def read_token(self, token: str) -> tuple[str, int]:
        try:
            payload, sig = token.split(".", 1)
            if not hmac.compare_digest(sig, self._sign(payload.encode())):
                raise UploadRejected("This upload link is not valid")
            data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        except (ValueError, json.JSONDecodeError) as exc:
            raise UploadRejected("This upload link is not valid") from exc
        if int(data["e"]) < time.time():
            raise UploadRejected("This upload link has expired. Start the upload again.")
        return check_key(str(data["k"])), int(data["m"])

    def _path(self, key: str) -> Path:
        p = (self.root / check_key(key)).resolve()
        if self.root not in p.parents:
            raise ValueError("key escapes the storage folder")
        return p

    async def upload_target(self, key: str, content_type: str, max_bytes: int) -> UploadTarget:
        return UploadTarget(url=f"{self.public_url}{self.upload_path}/{self.token(key, max_bytes)}",
                            headers={"content-type": content_type})

    async def accept(self, token: str, data: bytes) -> str:
        """The upload route: check the token and the size, then store. Returns the key."""
        key, max_bytes = self.read_token(token)
        if len(data) > max_bytes:
            raise UploadRejected(f"The file is larger than {max_bytes // (1024 * 1024)} MB.")
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return key

    async def get(self, key: str) -> bytes:
        try:
            return self._path(key).read_bytes()
        except FileNotFoundError:
            raise ObjectNotFound(key) from None

    async def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class SupabaseStorage:
    """A private Supabase Storage bucket. Uploads use Supabase's signed upload URLs; reads and deletes use
    the service role key, which never leaves the service."""

    def __init__(self, url: str, service_key: str, bucket: str) -> None:
        if not url or not service_key:
            raise RuntimeError("STORAGE_BACKEND=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
        self.base = url.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        self.headers = {"authorization": f"Bearer {service_key}", "apikey": service_key}

    async def upload_target(self, key: str, content_type: str, max_bytes: int) -> UploadTarget:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(f"{self.base}/object/upload/sign/{self.bucket}/{check_key(key)}",
                                     headers=self.headers)
            resp.raise_for_status()
        return UploadTarget(url=self.base + resp.json()["url"], headers={"content-type": content_type})

    async def get(self, key: str) -> bytes:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{self.base}/object/{self.bucket}/{check_key(key)}", headers=self.headers)
        if resp.status_code in (400, 404):
            raise ObjectNotFound(key)
        resp.raise_for_status()
        return resp.content

    async def delete(self, key: str) -> None:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.request("DELETE", f"{self.base}/object/{self.bucket}", headers=self.headers,
                                        json={"prefixes": [check_key(key)]})
        resp.raise_for_status()


def make_storage(upload_path: str, settings: StorageSettings | None = None) -> Storage:
    s = settings or StorageSettings()
    if s.storage_backend == "supabase":
        return SupabaseStorage(s.supabase_url, s.supabase_service_role_key, s.storage_bucket)
    if s.app_env not in ("local", "test", "preview"):
        raise RuntimeError("STORAGE_BACKEND=local is for development; set STORAGE_BACKEND=supabase")
    return LocalStorage(s.storage_local_dir, s.storage_public_url, upload_path, s.storage_signing_secret)
