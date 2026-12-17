from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "template"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
