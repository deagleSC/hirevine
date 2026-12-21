from functools import cached_property, lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "admin"

    # The services the admin API changes through their internal APIs (the owning service makes the change
    # and publishes the event; this service writes the audit log).
    identity_url: str = "http://localhost:8001"
    listing_url: str = "http://localhost:8003"
    plan_url: str = "http://localhost:8008"
    # AI and voice cost per candidate (Phase 8) comes from the analytics service, found in the list below.
    # Every service with background jobs, for the Jobs page: "name=url" pairs, comma separated.
    job_services: str = ("identity=http://localhost:8001,listing=http://localhost:8003,builder=http://localhost:8004,"
                         "application=http://localhost:8005,screening=http://localhost:8006,"
                         "notification=http://localhost:8007,plan=http://localhost:8008,"
                         "assessment=http://localhost:8010,interview=http://localhost:8011,"
                         "outcome=http://localhost:8012,analytics=http://localhost:8013")

    @cached_property
    def job_service_urls(self) -> dict[str, str]:
        pairs = (p.split("=", 1) for p in self.job_services.split(",") if "=" in p)
        return {name.strip(): url.strip() for name, url in pairs}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
