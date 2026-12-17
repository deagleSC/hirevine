import json
from functools import cached_property, lru_cache

from hirevine_core.config import ServiceSettings


class Settings(ServiceSettings):
    service_name: str = "plan"

    # Daily AI budgets in rupees, per workspace and for the whole platform (IST days). An admin can set
    # another value for one workspace or for the platform; that change wins over these defaults.
    ai_budget_workspace_inr: float = 100.0
    ai_budget_platform_inr: float = 2000.0
    # Prices in rupees per million tokens, as JSON {"model id": [input, output]}. Models not listed use
    # MODEL_PRICE_DEFAULT ("input,output"). Set them for the models in MODEL_DEFAULT and MODEL_OVERRIDES.
    model_prices: str = "{}"
    model_price_default: str = "10,40"

    @cached_property
    def prices(self) -> dict[str, tuple[float, float]]:
        raw = json.loads(self.model_prices or "{}")
        return {str(k): (float(v[0]), float(v[1])) for k, v in raw.items()}

    @cached_property
    def default_price(self) -> tuple[float, float]:
        a, _, b = self.model_price_default.partition(",")
        return float(a), float(b or a)

    def price(self, model: str) -> tuple[float, float]:
        return self.prices.get(model, self.default_price)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
