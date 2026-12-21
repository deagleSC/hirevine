from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "outcome"

    # The listing (title, company, the pipeline's steps and weights) and every candidate's stage runs.
    listing_url: str = "http://localhost:8003"
    application_url: str = "http://localhost:8005"
    # The evidence feedback drafts cite: resume analysis, assessment and take-home, AI interview.
    screening_url: str = "http://localhost:8006"
    assessment_url: str = "http://localhost:8010"
    interview_url: str = "http://localhost:8011"
    # The daily AI budget check before drafting. Empty: no budget check.
    plan_url: str = ""

    # Messages drafted per run and at once; a listing with more asks again (outcome.drafts.requested).
    draft_batch: int = 20
    draft_concurrency: int = 4


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
