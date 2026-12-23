"""Question text as candidates see it. The examples are from the production model on 23 December 2026."""

import pytest

from app.graphs.oa_generate import shape_problem, without_label


@pytest.mark.parametrize(("drafted", "shown"), [
    ("Skill: Python – Which code pattern is asynchronous?", "Which code pattern is asynchronous?"),
    ("**Skill: Python backend experience**  Explain what a virtual environment is.",
     "Explain what a virtual environment is."),
    ("Skill: REST API design in FastAPI (hard open question) – You are designing an endpoint.",
     "You are designing an endpoint."),
    ("Skill: Payments / ledger domain knowledge. Your system uses a ledger.", "Your system uses a ledger."),
    ("Name one skill: reading – and why?", "Name one skill: reading – and why?"),
    ("Which index suits a range query?", "Which index suits a range query?"),
])
def test_the_skill_name_is_not_part_of_the_question(drafted: str, shown: str) -> None:
    assert without_label(drafted) == shown


def test_a_skill_name_alone_is_not_a_question() -> None:
    q = {"kind": "open", "prompt": without_label("Skill: PostgreSQL"), "rubric": ["a point", "another point"]}
    assert shape_problem(q, []) == "names a skill but asks nothing"
