from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "builder"

    # The listing service's internal API, which the agent's tools call.
    listing_url: str = "http://localhost:8003"
    # The application service's internal API, which the pipeline assistant reads candidates from.
    application_url: str = "http://localhost:8005"
    # Pipeline assistant questions one manager can ask per minute, and one workspace per day.
    questions_per_minute: int = 10
    questions_per_day: int = 300
    # A chat turn holds the thread for at most this long, so a crashed turn can't lock it forever.
    turn_timeout_seconds: int = 180

    # The plan service answers the daily AI budget check before each turn. Empty: no budget check.
    plan_url: str = ""
    # Chat turns one manager can send per minute, and one workspace per day.
    turns_per_minute: int = 10
    turns_per_day: int = 300
    # Job descriptions one manager can attach per hour, and the largest file (the hosting limit is 4.5 MB).
    documents_per_hour: int = 30
    document_max_bytes: int = 4 * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
