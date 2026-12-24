from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "identity"

    # Ed25519 private key (PEM, PKCS8) that signs access tokens, and its key ID.
    identity_jwt_private_key: str = ""
    identity_jwt_kid: str = "dev"
    # Earlier public keys still listed in the JWKS during a rotation: JSON {"kid": "PEM", ...}.
    identity_jwt_previous_keys: str = "{}"

    access_token_ttl_seconds: int = 15 * 60
    refresh_token_ttl_days: int = 30
    # How long the previous refresh cookie still works when its replacement never reached the browser.
    refresh_retry_seconds: int = 30
    refresh_cookie_name: str = "hv_refresh"
    # Set to the shared parent domain in production (".hirevine.in") only if apps call the API cross-site.
    refresh_cookie_domain: str = ""

    # A reset link made by an admin is sent by hand, so it gets longer than an emailed one would.
    password_reset_ttl_hours: int = 24

    max_failed_logins: int = 5
    lockout_minutes: int = 15
    sign_in_attempts_per_ip: int = 30
    sign_in_window_minutes: int = 15


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
