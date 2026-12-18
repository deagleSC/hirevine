from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "assessment"

    # The listing's title, JD and pipeline version: what the question pool is written from.
    listing_url: str = "http://localhost:8003"

    # Seconds after the deadline that a save still counts, for answers already on their way when time ran out.
    grace_seconds: int = 15
    # Autosaves one candidate can send in a minute (the browser saves a few seconds after each change).
    saves_per_minute: int = 120

    # The plan service answers the daily AI budget check before generating a pool or grading open answers.
    # Empty: no budget check.
    plan_url: str = ""


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
