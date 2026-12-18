"""Keep these tests independent of the developer's machine.

AISettings reads the environment and the repo's .env files, so a real OPENROUTER_API_KEY or MODEL_DEFAULT
set for evals would change what the tests see. Every test starts from the code's defaults instead.
"""

import pytest

from hirevine_ai.models import AISettings, ai_settings


@pytest.fixture(autouse=True)
def _hermetic_ai_settings(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setitem(AISettings.model_config, "env_file", None)
    for name in AISettings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)
    ai_settings.cache_clear()
    yield
    ai_settings.cache_clear()
