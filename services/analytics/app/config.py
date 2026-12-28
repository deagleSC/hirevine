from functools import cached_property, lru_cache

from hirevine_core.config import ServiceSettings
from hirevine_core.pricing import ModelPrices


class Settings(ServiceSettings):
    service_name: str = "analytics"

    # The listing's pipeline (stage order and pass marks) and the frozen outcome decisions and scores.
    listing_url: str = "http://localhost:8003"
    outcome_url: str = "http://localhost:8012"
    # The organisation's listing allowance and applicant limits, for the usage report.
    plan_url: str = "http://localhost:8008"

    # The same model prices the plan service uses (rupees per million tokens), so cost here matches the budgets.
    model_prices: str = "{}"
    model_price_default: str = "10,40"
    # Voice interviews: rupees per minute of a voice session (LiveKit agent session, speech to text and text to
    # speech together). See docs/engineering/phase-8-analytics-and-demo.md for how the default was worked out.
    voice_price_inr_per_minute: float = 3.1

    @cached_property
    def price_table(self) -> ModelPrices:
        return ModelPrices.parse(self.model_prices, self.model_price_default)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
