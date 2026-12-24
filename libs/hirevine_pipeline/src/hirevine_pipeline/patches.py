"""Typed edit operations on a pipeline (a `PipelinePatch`), the pure applier, the diff and plain-language
descriptions. Ported from v1's override patches and reshaped for the five-node pipeline.

Operations are typed rather than RFC 6902 JSON Patch: a model asked for "drop the take-home" is far
more reliable choosing `remove_node` from a schema than writing a JSON pointer, and each operation can
be checked and described on its own. `apply_patch` never mutates its input, validates after every
operation so an error names the operation that broke the pipeline, and returns the diff.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, ValidationError

from hirevine_pipeline.definition import (
    NODE_LABELS,
    Criterion,
    Difficulty,
    Id,
    ItemWeight,
    MiddleType,
    Name,
    Percent,
    PipelineDefinition,
    RubricItem,
    ScoredType,
    Strict,
    SubmissionType,
    Text,
    default_node,
)

# ------------------------------------------------------------------ operations


class UpdateNode(Strict):
    """Threshold, weight or auto-advance of any step except outcome."""

    op: Literal["update_node"]
    node: ScoredType
    threshold: Percent | None = None
    weight: Percent | None = None
    auto_advance: bool | None = None


class AddCriterion(Strict):
    op: Literal["add_criterion"]
    criterion: Criterion


class CriterionFields(Strict):
    name: Name | None = None
    weight: ItemWeight | None = None
    must_have: bool | None = None


class UpdateCriterion(Strict):
    op: Literal["update_criterion"]
    criterion_id: Id
    fields: CriterionFields


class RemoveCriterion(Strict):
    op: Literal["remove_criterion"]
    criterion_id: Id


class UpdateTakeHome(Strict):
    op: Literal["update_take_home"]
    brief: Text | None = None
    deadline_days: Annotated[int, Field(ge=1, le=14)] | None = None
    effort_hours: Annotated[int, Field(ge=1, le=40)] | None = None
    submission_types: Annotated[list[SubmissionType], Field(min_length=1, max_length=2)] | None = None
    rubric: Annotated[list[RubricItem], Field(max_length=10)] | None = Field(
        None, description="Replaces the whole rubric: include the items to keep")


class UpdateAssessment(Strict):
    op: Literal["update_assessment"]
    question_count: Annotated[int, Field(ge=5, le=50)] | None = None
    mcq_share: Annotated[int, Field(ge=0, le=100)] | None = None
    time_limit_minutes: Annotated[int, Field(ge=10, le=120)] | None = None
    difficulty: Difficulty | None = None
    window_days: Annotated[int, Field(ge=1, le=14)] | None = None


class UpdateInterview(Strict):
    op: Literal["update_interview"]
    duration_minutes: Annotated[int, Field(ge=10, le=45)] | None = None
    focus_areas: Annotated[list[Name], Field(max_length=8)] | None = Field(
        None, description="Replaces the whole list: include the areas to keep")
    context: Annotated[str, Field(max_length=1000)] | None = None


class RemoveNode(Strict):
    op: Literal["remove_node"]
    node: MiddleType


class AddNode(Strict):
    """Adds an optional step with default settings, after `after` (default: just before outcome)."""

    op: Literal["add_node"]
    node: MiddleType
    after: Literal["resume_analysis", "take_home", "online_assessment", "ai_interview"] | None = None


class MoveNode(Strict):
    op: Literal["move_node"]
    node: MiddleType
    after: Literal["resume_analysis", "take_home", "online_assessment", "ai_interview"]


Operation = Annotated[
    UpdateNode | AddCriterion | UpdateCriterion | RemoveCriterion | UpdateTakeHome | UpdateAssessment
    | UpdateInterview | RemoveNode | AddNode | MoveNode,
    Field(discriminator="op"),
]


class PipelinePatch(BaseModel):
    """What the builder proposes and the manager approves: operations against one base version."""

    base_version: int
    operations: Annotated[list[Operation], Field(max_length=30)]


# ------------------------------------------------------------------ results


class PatchError(ValueError):
    def __init__(self, index: int, message: str) -> None:
        super().__init__(f"operation {index}: {message}")
        self.index = index
        self.message = message


class DiffEntry(BaseModel):
    """One changed value. `path` is `<node>.<field>`, with list items by ID: `resume_analysis.criteria[c2].weight`."""

    path: str
    kind: Literal["added", "removed", "changed", "moved"]
    node: str
    before: Any = None
    after: Any = None


class ApplyResult(BaseModel):
    definition: PipelineDefinition
    diff: list[DiffEntry]

    @property
    def changed_nodes(self) -> list[str]:
        return sorted({d.node for d in self.diff})


# ------------------------------------------------------------------ applier


def _node(data: dict[str, Any], node_type: str) -> dict[str, Any]:
    for n in data["nodes"]:
        if n["type"] == node_type:
            return n
    raise ValueError(f"the pipeline has no {NODE_LABELS.get(node_type, node_type).lower()} step")


def _set(target: dict[str, Any], op: BaseModel, skip: tuple[str, ...] = ("op",)) -> None:
    changes = {k: v for k, v in op.model_dump(mode="json", exclude_none=True).items() if k not in skip}
    if not changes:
        raise ValueError(f"{getattr(op, 'op', 'this operation')} needs at least one field to change")
    target.update(changes)


def _insert_after(nodes: list[dict[str, Any]], node: dict[str, Any], after: str | None) -> None:
    if after is None:
        nodes.insert(len(nodes) - 1, node)
        return
    for i, n in enumerate(nodes):
        if n["type"] == after:
            nodes.insert(i + 1, node)
            return
    raise ValueError(f"the pipeline has no {NODE_LABELS.get(after, after).lower()} step to put it after")


def _apply_one(data: dict[str, Any], op: BaseModel) -> None:
    nodes: list[dict[str, Any]] = data["nodes"]
    match op:
        case UpdateNode():
            _set(_node(data, op.node), op, skip=("op", "node"))
        case AddCriterion():
            crit = _node(data, "resume_analysis")["criteria"]
            if any(c["id"] == op.criterion.id for c in crit):
                raise ValueError(f"criterion ID {op.criterion.id!r} is already used")
            crit.append(op.criterion.model_dump(mode="json"))
        case UpdateCriterion():
            crit = _node(data, "resume_analysis")["criteria"]
            match_ = [c for c in crit if c["id"] == op.criterion_id]
            if not match_:
                raise ValueError(f"no criterion with ID {op.criterion_id!r}")
            _set(match_[0], op.fields, skip=())
        case RemoveCriterion():
            crit = _node(data, "resume_analysis")["criteria"]
            keep = [c for c in crit if c["id"] != op.criterion_id]
            if len(keep) == len(crit):
                raise ValueError(f"no criterion with ID {op.criterion_id!r}")
            if not keep:
                raise ValueError("resume analysis needs at least one criterion")
            _node(data, "resume_analysis")["criteria"] = keep
        case UpdateTakeHome():
            _set(_node(data, "take_home"), op)
        case UpdateAssessment():
            _set(_node(data, "online_assessment"), op)
        case UpdateInterview():
            _set(_node(data, "ai_interview"), op)
        case RemoveNode():
            node = _node(data, op.node)
            nodes.remove(node)
        case AddNode():
            if any(n["type"] == op.node for n in nodes):
                raise ValueError(f"the pipeline already has a {NODE_LABELS[op.node].lower()} step")
            _insert_after(nodes, default_node(op.node).model_dump(mode="json"), op.after)
        case MoveNode():
            if op.node == op.after:
                raise ValueError("a step can't move after itself")
            node = _node(data, op.node)
            nodes.remove(node)
            _insert_after(nodes, node, op.after)
        case _:  # pragma: no cover - the discriminated union makes this unreachable
            raise ValueError(f"unknown operation {op!r}")


def apply_patch(base: PipelineDefinition, operations: list[Any]) -> ApplyResult:
    data = base.model_dump(mode="json")
    for i, op in enumerate(operations):
        try:
            _apply_one(data, op)
            PipelineDefinition.model_validate(data)
        except ValidationError as exc:
            first = exc.errors()[0]
            raise PatchError(i, _friendly(first)) from exc
        except ValueError as exc:
            raise PatchError(i, str(exc)) from exc
    result = PipelineDefinition.model_validate(data)
    return ApplyResult(definition=result, diff=diff(base, result))


def _friendly(error: Any) -> str:
    msg = str(error.get("msg", "not valid"))
    return msg.removeprefix("Value error, ")


# ------------------------------------------------------------------ diff

_ITEM_LISTS = {"criteria", "rubric"}


def _diff_value(path: str, node: str, a: Any, b: Any, out: list[DiffEntry]) -> None:
    if a == b:
        return
    leaf = path.rsplit(".", 1)[-1]
    if leaf in _ITEM_LISTS and isinstance(a, list) and isinstance(b, list):
        by_a = {i["id"]: i for i in a}
        by_b = {i["id"]: i for i in b}
        for item in a:
            if item["id"] not in by_b:
                out.append(DiffEntry(path=f"{path}[{item['id']}]", kind="removed", node=node, before=item))
        for item in b:
            if item["id"] not in by_a:
                out.append(DiffEntry(path=f"{path}[{item['id']}]", kind="added", node=node, after=item))
            else:
                for k in item:
                    _diff_value(f"{path}[{item['id']}].{k}", node, by_a[item["id"]].get(k), item[k], out)
        return
    out.append(DiffEntry(path=path, kind="changed", node=node, before=a, after=b))


def diff(a: PipelineDefinition, b: PipelineDefinition) -> list[DiffEntry]:
    out: list[DiffEntry] = []
    a_nodes = {n.type: n.model_dump(mode="json") for n in a.nodes}
    b_nodes = {n.type: n.model_dump(mode="json") for n in b.nodes}
    for t in a_nodes:
        if t not in b_nodes:
            out.append(DiffEntry(path=t, kind="removed", node=t, before=a_nodes[t]))
    for t, after in b_nodes.items():
        before = a_nodes.get(t)
        if before is None:
            out.append(DiffEntry(path=t, kind="added", node=t, after=after))
            continue
        for k in after:
            if k != "type":
                _diff_value(f"{t}.{k}", t, before.get(k), after[k], out)
    common_a = [t for t in a.types if t in b_nodes]
    common_b = [t for t in b.types if t in a_nodes]
    if common_a != common_b:
        moved = [t for t in common_b if common_a.index(t) != common_b.index(t)]
        out.append(DiffEntry(path="order", kind="moved", node=moved[0] if moved else "order",
                             before=a.types, after=b.types))
    return out


# ------------------------------------------------------------------ describe

_FIELD_LABELS = {
    "threshold": "threshold", "weight": "weight", "auto_advance": "auto-advance", "brief": "brief",
    "deadline_days": "deadline (days)", "effort_hours": "expected effort (hours)",
    "submission_types": "submission types", "rubric": "rubric",
    "question_count": "number of questions", "mcq_share": "share of multiple-choice questions (%)",
    "time_limit_minutes": "time limit (minutes)", "difficulty": "difficulty", "window_days": "days to start",
    "must_have": "must-have", "name": "name",
    "duration_minutes": "length (minutes)", "focus_areas": "focus areas", "context": "interviewer context",
}


def _fmt(v: Any) -> str:
    if isinstance(v, bool):
        return "on" if v else "off"
    if isinstance(v, list):
        if v and isinstance(v[0], dict):
            return ", ".join(str(i.get("name", i)) for i in v)
        return ", ".join(str(i) for i in v) or "none"
    if isinstance(v, str) and len(v) > 60:
        return f"“{v[:57]}…”"
    return str(v)


def _fields(op: BaseModel, skip: tuple[str, ...] = ("op", "node")) -> str:
    changes = {k: v for k, v in op.model_dump(mode="json", exclude_none=True).items() if k not in skip}
    return ", ".join(f"{_FIELD_LABELS.get(k, k)} to {_fmt(v)}" for k, v in changes.items())


def describe(op: BaseModel, base: PipelineDefinition | None = None) -> str:
    """One plain-language line per operation, for the chat and the version history."""

    def crit_name(cid: str) -> str:
        if base is not None and base.has("resume_analysis"):
            for c in base.node("resume_analysis").criteria:
                if c.id == cid:
                    return f"“{c.name}”"
        return cid

    match op:
        case UpdateNode():
            return f"Set the {NODE_LABELS[op.node].lower()} {_fields(op)}"
        case AddCriterion():
            must = ", must-have" if op.criterion.must_have else ""
            return f"Add resume criterion “{op.criterion.name}” (weight {op.criterion.weight}{must})"
        case UpdateCriterion():
            return f"Change criterion {crit_name(op.criterion_id)}: {_fields(op.fields, skip=())}"
        case RemoveCriterion():
            return f"Remove criterion {crit_name(op.criterion_id)}"
        case UpdateTakeHome():
            return f"Set the take-home {_fields(op)}"
        case UpdateAssessment():
            return f"Set the online assessment {_fields(op)}"
        case UpdateInterview():
            return f"Set the AI interview {_fields(op)}"
        case RemoveNode():
            return f"Remove the {NODE_LABELS[op.node].lower()} step"
        case AddNode():
            where = f" after {NODE_LABELS[op.after].lower()}" if op.after else ""
            return f"Add a {NODE_LABELS[op.node].lower()} step{where}"
        case MoveNode():
            return f"Move the {NODE_LABELS[op.node].lower()} after {NODE_LABELS[op.after].lower()}"
    return str(op)  # pragma: no cover


def summarize(entries: list[DiffEntry]) -> list[str]:
    """Plain-language lines for a diff, used when a change came from the form rather than from chat."""
    lines: list[str] = []
    for d in entries:
        label = NODE_LABELS.get(d.node, d.node)
        if d.kind == "removed" and d.path == d.node:
            lines.append(f"Remove the {label.lower()} step")
        elif d.kind == "added" and d.path == d.node:
            lines.append(f"Add a {label.lower()} step")
        elif d.kind == "moved":
            lines.append("Reorder steps: " + " → ".join(NODE_LABELS.get(t, t) for t in d.after))
        elif d.kind == "added":
            lines.append(f"{label}: add “{(d.after or {}).get('name', d.path)}”")
        elif d.kind == "removed":
            lines.append(f"{label}: remove “{(d.before or {}).get('name', d.path)}”")
        else:
            field = d.path.split(".", 1)[1] if "." in d.path else d.path
            leaf = field.rsplit(".", 1)[-1]
            name = _FIELD_LABELS.get(leaf, leaf.replace("_", " "))
            if "[" in field:
                name = f"{field.split('[', 1)[1].split(']', 1)[0]} {name}"
            lines.append(f"{label}: {name} {_fmt(d.before)} → {_fmt(d.after)}")
    return lines
