from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "listing"

    # The builder's internal API: fetches an approved patch when the event arrives before (or instead of)
    # the builder's own call.
    builder_url: str = "http://localhost:8004"
    # Identity's internal API: the workspace name copied onto a listing when it is published.
    identity_url: str = "http://localhost:8001"

    # The plan service (Phase 3) reserves a listing slot on publish. With PLAN_URL empty (unit tests, or
    # running without the plan service) a stub in this service's own schema enforces the free plan's 2.
    plan_url: str = ""
    free_plan_listings: int = 2


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
