"""Twelve-factor settings: every value comes from the environment (or a local .env file)."""

from __future__ import annotations

import os
from functools import cached_property
from pathlib import Path
from typing import Any, Literal

from dotenv import dotenv_values
from pydantic import Field
from pydantic.fields import FieldInfo
from pydantic_settings import BaseSettings, PydanticBaseSettingsSource, SettingsConfigDict

ENV_FILES = (".env", "../../.env")


class ServicePrefixedSource(PydanticBaseSettingsSource):
    """`IDENTITY_DATABASE_URL` sets `database_url` for the identity service only, so one local .env can
    hold every service's values. It wins over the unprefixed name."""

    def __init__(self, settings_cls: type[BaseSettings], prefix: str) -> None:
        super().__init__(settings_cls)
        self.prefix = prefix

    def get_field_value(self, field: FieldInfo, field_name: str) -> tuple[Any, str, bool]:
        return None, field_name, False

    def __call__(self) -> dict[str, Any]:
        values: dict[str, str | None] = {}
        for f in reversed(ENV_FILES):  # later files are less specific
            if Path(f).is_file():
                values |= dotenv_values(f)
        values |= dict(os.environ)
        out: dict[str, Any] = {}
        for name in self.settings_cls.model_fields:
            key = f"{self.prefix}{name.upper()}"
            if values.get(key):
                out[name] = values[key]
        return out

Env = Literal["local", "test", "preview", "production"]


class ServiceSettings(BaseSettings):
    """Settings every service shares. A service subclasses this to add its own."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILES, env_file_encoding="utf-8", extra="ignore", frozen=True
    )

    @classmethod
    def settings_customise_sources(cls, settings_cls: type[BaseSettings], init_settings: PydanticBaseSettingsSource,
                                   env_settings: PydanticBaseSettingsSource,
                                   dotenv_settings: PydanticBaseSettingsSource,
                                   file_secret_settings: PydanticBaseSettingsSource):
        prefix = str(cls.model_fields["service_name"].default).upper().replace("-", "_") + "_"
        return (init_settings, ServicePrefixedSource(settings_cls, prefix), env_settings, dotenv_settings,
                file_secret_settings)

    service_name: str = "service"
    app_env: Env = "local"
    log_level: str = "INFO"

    # This service's own database role and schema (see hirevine_core.migrate).
    database_url: str = Field(default="", description="postgresql+asyncpg:// URL for this service's role")
    db_pool_size: int = 5

    # Access tokens: issued by identity, verified everywhere against its JWKS.
    jwt_issuer: str = "hirevine-identity"
    jwt_audience: str = "hirevine"
    jwks_url: str = ""
    # Inline JWKS JSON. Identity itself and tests use it to skip the HTTP fetch.
    jwks_json: str = ""

    # Service-to-service tokens: this service's Ed25519 private key, and the public keys of callers
    # it trusts, as JSON {"service-name": "-----BEGIN PUBLIC KEY-----..."}.
    service_signing_key: str = ""
    service_trusted_keys: str = "{}"

    # Browser origins allowed by CORS (comma separated). The gateway sets the same list.
    cors_origins: str = "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:3002"

    # Events and jobs.
    event_dispatcher: Literal["inngest", "inline", "recording"] = "inngest"
    inngest_dev: bool = True
    inngest_base_url: str = ""
    inngest_event_key: str = ""
    inngest_signing_key: str = ""
    # Origin Inngest uses to call this service back (needed in Docker, where the host name differs).
    inngest_serve_origin: str = ""

    # Observability. Both are off when unset.
    sentry_dsn: str = ""
    otel_exporter_otlp_endpoint: str = ""
    otel_sample_ratio: float = 1.0

    @property
    def is_dev(self) -> bool:
        return self.app_env in ("local", "test")

    @cached_property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]
