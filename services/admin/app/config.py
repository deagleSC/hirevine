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
    # Every service with background jobs, for service health and failed jobs: "name=url" pairs, comma separated.
    job_services: str = ("identity=http://localhost:8001,listing=http://localhost:8003,builder=http://localhost:8004,"
                         "application=http://localhost:8005,screening=http://localhost:8006,"
                         "notification=http://localhost:8007,plan=http://localhost:8008,"
                         "assessment=http://localhost:8010,interview=http://localhost:8011,"
                         "outcome=http://localhost:8012,analytics=http://localhost:8013")

    # Read-only keys for the Observability page. Each is optional: without one, that vendor's figure is typed in by
    # hand. They stay on the server, and no page or log shows them. "vendor" in the name keeps a VERCEL_TOKEN or
    # GITHUB_TOKEN that happens to be in the environment from being used here.
    vendor_vercel_token: str = ""
    vercel_team_id: str = "team_POS8E6TthpQoIWBN4USXpkGw"
    vendor_inngest_api_key: str = ""
    vendor_sentry_token: str = ""
    vendor_sentry_org: str = ""
    # The repository is public, so this only raises GitHub's limit on questions from a shared address.
    vendor_github_token: str = ""
    github_repo: str = "deagleSC/hirevine"

    # The marketing site's PostHog project (a number), and a personal API key that may only run queries on it.
    posthog_url: str = "https://eu.posthog.com"
    posthog_project_id: str = "418095"
    posthog_api_key: str = ""

    @cached_property
    def job_service_urls(self) -> dict[str, str]:
        pairs = (p.split("=", 1) for p in self.job_services.split(",") if "=" in p)
        return {name.strip(): url.strip() for name, url in pairs}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
