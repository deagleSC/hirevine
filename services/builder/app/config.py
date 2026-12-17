from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "builder"

    # The listing service's internal API, which the agent's tools call.
    listing_url: str = "http://localhost:8003"
    # A chat turn holds the thread for at most this long, so a crashed turn can't lock it forever.
    turn_timeout_seconds: int = 180


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
