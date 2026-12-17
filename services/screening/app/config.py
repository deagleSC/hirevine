from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "screening"

    # The listing's criteria for the applied version, and the candidate's name (redacted wherever it appears).
    listing_url: str = "http://localhost:8003"
    identity_url: str = "http://localhost:8001"

    # Resume files (product spec: PDF or DOCX, up to 10 MB).
    resume_max_bytes: int = 10 * 1024 * 1024
    # Resume uploads one candidate can start in an hour.
    uploads_per_hour: int = 20

    # The plan service answers the daily AI budget check before each analysis. Empty: no budget check.
    plan_url: str = ""


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
