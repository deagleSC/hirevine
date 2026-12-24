"""The pipeline definition (schema version 1): the ordered nodes a candidate passes through.

Rules (product spec, Hiring pipeline):

- Resume analysis is always first and outcome is always last; neither can be removed.
- Take-home, online assessment and AI interview are optional, appear at most once each, and can be
  put in any order between the two.
- Every node but outcome has a threshold (0 to 100) the AI recommends against, a weight in the final
  absolute score, and an auto-advance switch. Auto-reject does not exist.

Each node type appears at most once, so a node's type is also its ID.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

SCHEMA_VERSION = 1

NodeType = Literal["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"]
MiddleType = Literal["take_home", "online_assessment", "ai_interview"]
ScoredType = Literal["resume_analysis", "take_home", "online_assessment", "ai_interview"]
NODE_TYPES: tuple[NodeType, ...] = ("resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome")
MIDDLE_TYPES: tuple[MiddleType, ...] = ("take_home", "online_assessment", "ai_interview")

NODE_LABELS: dict[str, str] = {
    "resume_analysis": "Resume analysis",
    "take_home": "Take-home assignment",
    "online_assessment": "Online assessment",
    "ai_interview": "AI interview",
    "outcome": "Outcome",
}

#: Default weights in the final absolute score (product spec, Match scores).
DEFAULT_WEIGHTS: dict[str, int] = {"resume_analysis": 25, "take_home": 25, "online_assessment": 20, "ai_interview": 30}

Id = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_-]{0,31}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Percent = Annotated[int, Field(ge=0, le=100)]
ItemWeight = Annotated[int, Field(ge=1, le=5)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Criterion(Strict):
    """One JD requirement resume analysis scores, with quoted evidence."""

    id: Id
    name: Name
    weight: ItemWeight = 3
    must_have: bool = False


class RubricItem(Strict):
    id: Id
    name: Name
    weight: ItemWeight = 3
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class _Scored(Strict):
    threshold: Percent = 60
    weight: Percent = 0
    auto_advance: bool = False


class ResumeAnalysisNode(_Scored):
    type: Literal["resume_analysis"] = "resume_analysis"
    weight: Percent = DEFAULT_WEIGHTS["resume_analysis"]
    criteria: Annotated[list[Criterion], Field(min_length=1, max_length=15)]

    @model_validator(mode="after")
    def _unique(self) -> ResumeAnalysisNode:
        ids = [c.id for c in self.criteria]
        if len(ids) != len(set(ids)):
            raise ValueError("criterion IDs must be unique")
        names = [c.name.casefold() for c in self.criteria]
        if len(names) != len(set(names)):
            raise ValueError("criterion names must be unique")
        return self


SubmissionType = Literal["github", "document"]


class TakeHomeNode(_Scored):
    type: Literal["take_home"] = "take_home"
    weight: Percent = DEFAULT_WEIGHTS["take_home"]
    brief: Text = ""
    rubric: Annotated[list[RubricItem], Field(max_length=10)] = []
    deadline_days: Annotated[int, Field(ge=1, le=14)] = 5
    effort_hours: Annotated[int, Field(ge=1, le=40)] | None = Field(
        None, description="About how many hours the work takes. Candidates see it")
    submission_types: Annotated[list[SubmissionType], Field(min_length=1, max_length=2)] = ["github", "document"]

    @model_validator(mode="after")
    def _unique(self) -> TakeHomeNode:
        if len(set(self.submission_types)) != len(self.submission_types):
            raise ValueError("submission types must be unique")
        ids = [r.id for r in self.rubric]
        if len(ids) != len(set(ids)):
            raise ValueError("rubric item IDs must be unique")
        return self


Difficulty = Literal["easy", "medium", "hard", "mixed"]


class OnlineAssessmentNode(_Scored):
    type: Literal["online_assessment"] = "online_assessment"
    weight: Percent = DEFAULT_WEIGHTS["online_assessment"]
    question_count: Annotated[int, Field(ge=5, le=50)] = 20
    mcq_share: Annotated[int, Field(ge=0, le=100, description="Percent of questions that are multiple choice")] = 70
    time_limit_minutes: Annotated[int, Field(ge=10, le=120)] = 30
    difficulty: Difficulty = "mixed"
    window_days: Annotated[int, Field(ge=1, le=14, description="Days the candidate has to start")] = 3


class AiInterviewNode(_Scored):
    type: Literal["ai_interview"] = "ai_interview"
    weight: Percent = DEFAULT_WEIGHTS["ai_interview"]
    duration_minutes: Annotated[int, Field(ge=10, le=45)] = 20
    focus_areas: Annotated[list[Name], Field(max_length=8)] = []
    context: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


class OutcomeNode(Strict):
    type: Literal["outcome"] = "outcome"


Node = Annotated[
    ResumeAnalysisNode | TakeHomeNode | OnlineAssessmentNode | AiInterviewNode | OutcomeNode,
    Field(discriminator="type"),
]


class PipelineDefinition(Strict):
    schema_version: Literal[1] = SCHEMA_VERSION
    nodes: list[Node]

    @model_validator(mode="after")
    def _order(self) -> PipelineDefinition:
        types = [n.type for n in self.nodes]
        if not types or types[0] != "resume_analysis":
            raise ValueError("resume analysis must be the first step")
        if types[-1] != "outcome":
            raise ValueError("outcome must be the last step")
        if len(types) != len(set(types)):
            raise ValueError("each step can appear only once")
        return self

    def node(self, node_type: str) -> Any:
        for n in self.nodes:
            if n.type == node_type:
                return n
        raise KeyError(node_type)

    def has(self, node_type: str) -> bool:
        return any(n.type == node_type for n in self.nodes)

    @property
    def types(self) -> list[str]:
        return [n.type for n in self.nodes]


def default_node(node_type: str, **fields: Any) -> Any:
    """A node with default settings. Resume analysis needs criteria, so it gets a placeholder."""
    match node_type:
        case "resume_analysis":
            fields.setdefault("criteria", [Criterion(id="c1", name="Relevant experience", weight=3)])
            return ResumeAnalysisNode(**fields)
        case "take_home":
            return TakeHomeNode(**fields)
        case "online_assessment":
            return OnlineAssessmentNode(**fields)
        case "ai_interview":
            return AiInterviewNode(**fields)
        case "outcome":
            return OutcomeNode()
    raise ValueError(f"unknown step {node_type!r}")


def default_pipeline(criteria: list[Criterion] | None = None) -> PipelineDefinition:
    """The five default nodes, in the default order."""
    resume = default_node("resume_analysis", **({"criteria": criteria} if criteria else {}))
    return PipelineDefinition(nodes=[resume, *(default_node(t) for t in MIDDLE_TYPES), OutcomeNode()])


def text_fields(defn: PipelineDefinition) -> list[tuple[str, str]]:
    """Every free-text value in the pipeline as (location, text), for the policy scan."""
    out: list[tuple[str, str]] = []
    for n in defn.nodes:
        match n:
            case ResumeAnalysisNode():
                out += [(f"resume_analysis.criteria.{c.id}", c.name) for c in n.criteria]
            case TakeHomeNode():
                out.append(("take_home.brief", n.brief))
                out += [(f"take_home.rubric.{r.id}", f"{r.name}. {r.description}") for r in n.rubric]
            case AiInterviewNode():
                out += [(f"ai_interview.focus_areas.{i}", f) for i, f in enumerate(n.focus_areas)]
                out.append(("ai_interview.context", n.context))
    return [(loc, t) for loc, t in out if t.strip()]
