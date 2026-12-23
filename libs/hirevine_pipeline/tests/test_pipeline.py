import pytest
from pydantic import TypeAdapter, ValidationError

from hirevine_pipeline import PatchError, PipelineDefinition, apply_patch, default_pipeline, describe
from hirevine_pipeline.definition import Criterion, text_fields
from hirevine_pipeline.patches import Operation
from hirevine_pipeline.policy import PolicyFlag, fix, merge, quote_in, scan

ops = TypeAdapter(list[Operation])


def base() -> PipelineDefinition:
    return default_pipeline([Criterion(id="c1", name="Python", weight=5, must_have=True),
                             Criterion(id="c2", name="PostgreSQL", weight=3)])


def test_default_pipeline_has_five_nodes_in_order():
    d = base()
    assert d.types == ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
    assert [d.node(t).weight for t in d.types[:-1]] == [25, 25, 20, 30]


@pytest.mark.parametrize("types, message", [
    (["take_home", "resume_analysis", "outcome"], "resume analysis must be the first step"),
    (["resume_analysis", "outcome", "take_home"], "outcome must be the last step"),
    (["resume_analysis", "take_home", "take_home", "outcome"], "only once"),
])
def test_order_rules(types, message):
    crit = {"criteria": [{"id": "c1", "name": "x"}]}
    nodes = [{"type": t, **(crit if t == "resume_analysis" else {})} for t in types]
    with pytest.raises(ValidationError, match=message):
        PipelineDefinition.model_validate({"nodes": nodes})


def test_apply_is_pure_and_returns_a_diff():
    b = base()
    before = b.model_dump()
    res = apply_patch(b, ops.validate_python([
        {"op": "update_assessment", "time_limit_minutes": 45},
        {"op": "remove_node", "node": "take_home"},
    ]))
    assert b.model_dump() == before
    assert res.definition.types == ["resume_analysis", "online_assessment", "ai_interview", "outcome"]
    assert res.definition.node("online_assessment").time_limit_minutes == 45
    kinds = {(d.path, d.kind) for d in res.diff}
    assert ("take_home", "removed") in kinds and ("online_assessment.time_limit_minutes", "changed") in kinds


def test_resume_analysis_and_outcome_cannot_be_removed():
    with pytest.raises(ValidationError):
        ops.validate_python([{"op": "remove_node", "node": "resume_analysis"}])
    with pytest.raises(ValidationError):
        ops.validate_python([{"op": "remove_node", "node": "outcome"}])


def test_removing_every_optional_step_leaves_resume_and_outcome():
    res = apply_patch(base(), ops.validate_python([{"op": "remove_node", "node": t}
                                                   for t in ("take_home", "online_assessment", "ai_interview")]))
    assert res.definition.types == ["resume_analysis", "outcome"]


def test_errors_name_the_operation():
    with pytest.raises(PatchError) as exc:
        apply_patch(base(), ops.validate_python([
            {"op": "update_node", "node": "take_home", "threshold": 70},
            {"op": "remove_criterion", "criterion_id": "nope"},
        ]))
    assert exc.value.index == 1 and "no criterion" in exc.value.message


def test_last_criterion_cannot_be_removed():
    with pytest.raises(PatchError, match="at least one criterion"):
        apply_patch(base(), ops.validate_python([{"op": "remove_criterion", "criterion_id": "c1"},
                                                 {"op": "remove_criterion", "criterion_id": "c2"}]))


def test_move_and_add_node():
    res = apply_patch(base(), ops.validate_python([
        {"op": "move_node", "node": "ai_interview", "after": "resume_analysis"},
    ]))
    assert res.definition.types[1] == "ai_interview"
    assert any(d.kind == "moved" for d in res.diff)
    removed = apply_patch(base(), ops.validate_python([{"op": "remove_node", "node": "take_home"}])).definition
    added = apply_patch(removed, ops.validate_python([{"op": "add_node", "node": "take_home",
                                                       "after": "online_assessment"}])).definition
    assert added.types == ["resume_analysis", "online_assessment", "take_home", "ai_interview", "outcome"]
    with pytest.raises(PatchError, match="already has"):
        apply_patch(base(), ops.validate_python([{"op": "add_node", "node": "take_home"}]))


def test_empty_update_is_refused():
    with pytest.raises(PatchError, match="at least one field"):
        apply_patch(base(), ops.validate_python([{"op": "update_assessment"}]))


def test_describe_reads_plainly():
    b = base()
    [a, c] = ops.validate_python([{"op": "update_assessment", "time_limit_minutes": 45},
                                  {"op": "update_criterion", "criterion_id": "c2", "fields": {"must_have": True}}])
    assert describe(a, b) == "Set the online assessment time limit (minutes) to 45"
    assert describe(c, b) == "Change criterion “PostgreSQL”: must-have to on"


@pytest.mark.parametrize("text, category", [
    ("Candidates should be below 30 years of age.", "age"),
    ("Age: 22-28 years", "age"),
    ("We want young and energetic candidates", "age"),
    ("Male candidates preferred for field work", "gender"),
    ("Native English speaker required", "language"),
    ("Indian nationals only", "nationality"),
    ("Unmarried candidates only", "marital_status"),
    ("Must be good-looking and presentable", "appearance"),
    ("Hindu candidates preferred", "religion"),
    ("Should be physically fit with no disabilities", "disability"),
])
def test_rules_flag_protected_traits(text, category):
    [flag, *_] = scan("description", text)
    assert flag.category == category and quote_in(text, flag.quote)


@pytest.mark.parametrize("text", [
    "5+ years of backend experience with Python and PostgreSQL.",
    "Over 10 years of experience leading teams; under 15 people reporting to you.",
    "We welcome applicants of every gender, religion, caste, age and ability.",
    "Fluent written and spoken English. Must be eligible to work in India.",
    "You will own the payments service and mentor two engineers.",
])
def test_rules_leave_neutral_text_alone(text):
    assert scan("description", text) == []


def test_text_fields_and_merge():
    b = apply_patch(base(), ops.validate_python([
        {"op": "update_interview", "context": "Prefer male candidates", "focus_areas": ["System design"]},
    ])).definition
    fields = dict(text_fields(b))
    assert fields["ai_interview.context"] == "Prefer male candidates"
    flags = [f for loc, t in text_fields(b) for f in scan(loc, t)]
    assert [f.field for f in flags] == ["ai_interview.context"]
    assert len(merge(flags, flags)) == 1


@pytest.mark.parametrize(("text", "before", "after", "result"), [
    ("Build APIs. Male candidates preferred. Ship weekly.", "Male candidates preferred.", "",
     "Build APIs. Ship weekly."),
    ("Male engineers who can lead a small platform team.", None, "Engineers who can lead a small platform team.",
     "Engineers who can lead a small platform team."),
    ("Needs Python, SQL, age below 30, and Kafka.", None, "Needs Python, SQL, and Kafka.",
     "Needs Python, SQL, and Kafka."),
    ("He will own payments.", None, "You will own payments.", "You will own payments."),
    ("Team:\n- Python\n- No kids\n- SQL", "No kids", "", "Team:\n- Python\n- SQL"),
    ("Indian nationals only", None, "Must be eligible to work in the job's location",
     "Must be eligible to work in the job's location"),
])
def test_a_flag_has_a_suggested_edit(text: str, before: str | None, after: str, result: str) -> None:
    [flag] = scan("description", text)
    found = fix(text, flag)
    assert found is not None
    assert (found[0].before, found[0].after, found[1]) == (before or text, after, result)
    assert scan("description", found[1]) == []


def test_a_suggested_edit_is_never_flagged_itself() -> None:
    flag = PolicyFlag(field="description", quote="digital native", category="age", reason="r", suggestion="s",
                      source="model", replacement="recent graduates only")
    assert fix("We want a digital native.", flag) is None
    assert fix("Nothing like that here.", flag) is None
