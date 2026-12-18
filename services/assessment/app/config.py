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

    # Take-homes (Phase 5). GitHub is asked whether a repository is public and for its commit at hand-in;
    # codeload serves that commit's files for review. A token (no scopes) only raises GitHub's rate limit.
    github_api_url: str = "https://api.github.com"
    github_codeload_url: str = "https://codeload.github.com"
    github_token: str = ""
    # Repositories larger than this on GitHub (its size, in MB) are refused at hand-in; the download is capped
    # at the same size. Documents are capped at 10 MB, like resumes.
    takehome_max_repo_mb: int = 50
    takehome_max_document_bytes: int = 10 * 1024 * 1024
    # Hand-in tries one candidate can make in an hour (each GitHub link is checked against GitHub).
    takehome_tries_per_hour: int = 20
    # Days an extension adds when the manager doesn't say.
    takehome_extension_days: int = 2


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
