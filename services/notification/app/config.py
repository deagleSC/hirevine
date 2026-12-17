from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "notification"

    # Listing titles for the notification text (events carry IDs only).
    listing_url: str = "http://localhost:8003"

    # The live stream: how often it checks for new notifications, and how long one connection lives
    # (under Vercel's 300-second limit; the browser reconnects).
    stream_poll_seconds: float = 3.0
    stream_max_seconds: float = 240.0
    stream_heartbeat_seconds: float = 15.0


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
