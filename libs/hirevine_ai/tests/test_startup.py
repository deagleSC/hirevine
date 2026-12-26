"""A service answers its first request after a quiet spell only once it has loaded, so the AI libraries, which take
about as long to load as everything else together, wait for the first model call."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

SERVICES = Path(__file__).parents[3] / "services"
HEAVY = ("langchain", "langchain_core", "langchain_openai", "langgraph", "langsmith", "openai", "pymupdf", "docx")


@pytest.mark.parametrize("service", ["assessment", "builder", "interview", "outcome", "screening"])
def test_a_service_starts_without_the_ai_libraries(service: str) -> None:
    code = f"import sys, app.main; print(*[m for m in {HEAVY} if m in sys.modules])"
    # The fake provider's offline answers do load LangChain, so start as production does.
    # Nothing connects to the database until a request needs it.
    env = os.environ | {"MODEL_PROVIDER": "openrouter", "OPENROUTER_API_KEY": "test",
                        "DATABASE_URL": "postgresql+asyncpg://test:test@localhost/test"}
    out = subprocess.run([sys.executable, "-c", code], cwd=SERVICES / service, env=env, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == ""
