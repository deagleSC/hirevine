"""resume_analysis on its own, with scripted model answers."""

from __future__ import annotations

import pytest

from hirevine_ai.fake import FakeChatModel

from app.graphs import resume_analysis
from app.graphs.schemas import ResumeScores
from tests.conftest import CRITERIA
from tests.resumes import RESUME_LINES


@pytest.fixture(autouse=True)
def reset_fake():
    FakeChatModel.reset()
    yield
    FakeChatModel.reset()


async def test_a_made_up_quote_is_retried_once_then_scores_zero() -> None:
    FakeChatModel.script(ResumeScores,
                         {"scores": [{"criterion_id": "py", "score": 4, "rationale": "x", "quote": "Expert in Python"},
                                     {"criterion_id": "pg", "score": 3, "rationale": "x",
                                      "quote": "Designed PostgreSQL schemas and tuned slow queries"},
                                     {"criterion_id": "k8s", "score": 0, "rationale": "x", "quote": ""}]},
                         {"scores": [{"criterion_id": "py", "score": 4, "rationale": "x",
                                      "quote": "still not in the resume"}]})
    out = await resume_analysis.analyse(RESUME_LINES, CRITERIA, known_names=["Priya Raman"])
    by_id = {e["criterion_id"]: e for e in out["evidence"]}
    assert by_id["py"]["score"] == 0 and not by_id["py"]["verified"]
    assert by_id["pg"]["score"] == 3 and by_id["pg"]["verified"]
    assert {"no_evidence", "missing_must_have"} <= set(out["flags"])
    assert out["score"] == round(100 * 4 * 3 / (4 * 11), 1)
    score_calls = [c for c in FakeChatModel.calls if c[0] == "ResumeScores"]
    assert len(score_calls) == 2 and "do not appear in the resume" in score_calls[1][1][-1].content


async def test_the_model_never_sees_the_name_or_contact_details() -> None:
    await resume_analysis.analyse(RESUME_LINES, CRITERIA, known_names=["Priya Raman"])
    prompts = " ".join(str(m.content) for _, msgs in FakeChatModel.calls for m in msgs)
    for secret in ("Priya", "Raman", "98765", "example.com", "Female", "Indiranagar"):
        assert secret not in prompts, secret
    assert "<candidate_data>" in prompts


def test_language_check() -> None:
    assert resume_analysis.language(RESUME_LINES) == "en"
    assert resume_analysis.language(["वरिष्ठ बैकएंड इंजीनियर, सात वर्षों का अनुभव"] * 5) == "other"
