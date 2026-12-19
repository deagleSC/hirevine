from functools import lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "interview"

    # The listing's title, JD and the AI interview node's settings (duration, focus areas, context).
    listing_url: str = "http://localhost:8003"
    # Resume analysis evidence and resume search (redacted chunks) for the plan and each question.
    screening_url: str = "http://localhost:8006"
    # The daily AI budget check before an interview starts and before scoring. Empty: no budget check.
    plan_url: str = ""

    # Seconds after the end of the interview that an answer already on its way still counts.
    grace_seconds: int = 30
    # The interviewer wraps up when this many seconds are left (engineering design: at 2 minutes).
    wrap_up_seconds: int = 120
    # Starts (and rejoins) one candidate can make in an hour, and answers in a minute.
    starts_per_hour: int = 20
    answers_per_minute: int = 20

    # Voice (LiveKit Cloud). Without all three, interviews are typed only and the candidate is told why.
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""
    # The agent name the voice agent registers with (services/voice-agent), dispatched through the join token.
    livekit_agent_name: str = "hirevine-interviewer"
    # Where the voice agent reaches this service: the public gateway origin (the agent runs on LiveKit Cloud,
    # outside our network). Local: http://localhost:8080.
    agent_api_url: str = "http://localhost:8080"
    # Signs the per-session token the agent uses. Empty: derived from SERVICE_SIGNING_KEY.
    agent_token_secret: str = ""

    @property
    def voice_enabled(self) -> bool:
        return bool(self.livekit_url and self.livekit_api_key and self.livekit_api_secret)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
