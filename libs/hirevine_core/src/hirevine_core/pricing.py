"""Model prices in rupees per million tokens, shared by the plan service (budgets) and the analytics service (cost
per candidate) so both price a call the same way.

`MODEL_PRICES` is JSON {"provider/model": [input, output]}; any model not listed costs `MODEL_PRICE_DEFAULT`
("input,output", or one number for both)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from decimal import Decimal


@dataclass(frozen=True)
class ModelPrices:
    prices: dict[str, tuple[float, float]] = field(default_factory=dict)
    default: tuple[float, float] = (10.0, 40.0)

    @classmethod
    def parse(cls, model_prices: str = "{}", model_price_default: str = "10,40") -> ModelPrices:
        raw = json.loads(model_prices or "{}")
        a, _, b = (model_price_default or "10,40").partition(",")
        return cls({str(k): (float(v[0]), float(v[1])) for k, v in raw.items()}, (float(a), float(b or a)))

    def price(self, model: str) -> tuple[float, float]:
        return self.prices.get(model, self.default)

    def cost_inr(self, model: str, input_tokens: int, output_tokens: int) -> Decimal:
        pin, pout = self.price(model)
        return Decimal(str(round((input_tokens * pin + output_tokens * pout) / 1_000_000, 4)))
