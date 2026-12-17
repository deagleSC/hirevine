from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "listing"

    # The builder's internal API: fetches an approved patch when the event arrives before (or instead of)
    # the builder's own call.
    builder_url: str = "http://localhost:8004"
    # Identity's internal API: the workspace name copied onto a listing when it is published.
    identity_url: str = "http://localhost:8001"

    # The plan service arrives in Phase 3. Until then PLAN_URL is empty and a stub in this service's own
    # schema reserves listings against the free plan's limit, so the publish saga runs end to end.
    plan_url: str = ""
    free_plan_listings: int = 2


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
