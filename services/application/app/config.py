from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "application"

    # Internal APIs this service calls: the listing (is it open, which pipeline), the resume (uploaded,
    # readable and the candidate's own) and the candidate's name for the manager's board.
    listing_url: str = "http://localhost:8003"
    screening_url: str = "http://localhost:8006"
    identity_url: str = "http://localhost:8001"

    # The plan service admits applicants against the listing's cap. With PLAN_URL empty (unit tests, or
    # running without the plan service) a stub in this schema counts them against APPLICANT_CAP instead.
    plan_url: str = ""
    applicant_cap: int = 200
    # Applications one candidate can start in an hour.
    applies_per_hour: int = 20

    # The consent text version the candidate app shows. An older version is refused, so a candidate never
    # applies on a notice they weren't shown.
    consent_version: str = "2026-12-ai-processing-v1"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
