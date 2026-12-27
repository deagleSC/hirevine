"""What the builder's models are asked to return. Each schema is one structured-output call."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from hirevine_pipeline.definition import Difficulty
from hirevine_pipeline.patches import Operation
from hirevine_pipeline.policy import Category

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


# Some models write "Mid-level" with a hyphen and spaces that look normal and aren't, so search, comparison and line
# breaks fail on them. Quotes from the JD are left alone: they must match it character for character.
_LOOKALIKES = str.maketrans({"\u00a0": " ", "\u202f": " ", "\u2007": " ", "\u2009": " ", "\u2010": "-", "\u2011": "-",
                             "\u200b": None, "\ufeff": None})


def plain(value: Any) -> Any:
    """`value` with look-alike spaces and hyphens in its text replaced by ordinary ones, at any depth."""
    if isinstance(value, str):
        return value.translate(_LOOKALIKES)
    if isinstance(value, list):
        return [plain(v) for v in value]
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    return value


class PlainText(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def _plain(cls, data: Any) -> Any:
        return plain(data)


class InputKind(BaseModel):
    """classify_input: is the first message a job description?"""

    kind: Literal["job_description", "not_job_description"] = Field(
        description="job_description only for a job posting or role description (responsibilities, requirements). "
                    "A resume, a question, a greeting, a joke or a fragment is not_job_description.")
    reply: Annotated[str, StringConstraints(max_length=600)] = Field(
        "", description="For not_job_description: one or two friendly sentences asking for the job description.")


class CriterionDraft(BaseModel):
    name: Line = Field(description="A skill or experience the JD asks for, 1 to 5 words, e.g. 'PostgreSQL'")
    weight: Annotated[int, Field(ge=1, le=5)] = Field(3, description="5 = central to the role, 1 = minor")
    must_have: bool = Field(False, description="True only if the JD says it is required")


class RubricDraft(BaseModel):
    name: Line
    weight: Annotated[int, Field(ge=1, le=5)] = 3
    description: Annotated[str, StringConstraints(max_length=300)] = ""


class ListingDraft(PlainText):
    """draft_listing: the listing fields and the parts of the pipeline that depend on the JD."""

    title: Line = Field(description="The name of the role as the JD states it, without location or work mode")
    location: Short = Field("", description="City or 'Remote' as stated in the JD; empty if not stated")
    seniority: Literal["intern", "junior", "mid", "senior", "lead", "principal"] | None = Field(
        None, description="From the title or years of experience; null if unclear")
    summary: Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)] = Field(
        description="Two or three neutral sentences on what the person will do. No requirements about who they are.")
    criteria: Annotated[list[CriterionDraft], Field(min_length=1, max_length=10)] = Field(
        description="3 to 8 job-related skills or experiences resume analysis should score. Never age, gender, "
                    "nationality, religion, caste, marital status, disability, appearance or college name.")
    take_home_brief: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1200)] = Field(
        description="A take-home task a strong candidate finishes in 3 to 4 hours, grounded in the role's real work")
    take_home_rubric: Annotated[list[RubricDraft], Field(min_length=1, max_length=5)] = Field(
        description="2 to 4 rubric items for reviewing the take-home")
    assessment_difficulty: Difficulty = Field("mixed", description="Difficulty of the online assessment")
    interview_focus_areas: Annotated[list[Line], Field(min_length=1, max_length=5)] = Field(
        description="2 to 4 topics the AI interviewer should probe, from the JD")


class PatchProposal(PlainText):
    """propose_patch: the smallest list of operations that does what the manager asked."""

    operations: Annotated[list[Operation], Field(max_length=8)] = Field(
        description="Operations in order. Empty when the request is a question, is unclear, can't be done with "
                    "these operations, or would screen on a protected trait.")
    on_topic: bool = Field(True, description="False when the request is not about this listing or its pipeline")
    publish: bool = Field(False, description="True only when the manager approves the listing as it is or asks to "
                                             "publish it, with no change left to make")
    reply: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)] = Field(
        description="One or two sentences to the manager: what the change does, or the question you need answered, "
                    "or why nothing can change.")


class FoundFlag(BaseModel):
    quote: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=200)] = Field(
        description="The exact words from the JD, copied character for character")
    category: Category
    reason: Annotated[str, StringConstraints(max_length=200)] = Field(description="Why it can exclude people")
    suggestion: Annotated[str, StringConstraints(max_length=300)] = Field(
        description="Neutral wording that keeps the job-related need, if there is one")
    replacement: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = Field(
        "", description="Neutral words to put exactly in the quote's place, so the sentence still reads well. Empty "
                        "when the quote has no job-related need and should just go.")


class PolicyFindings(BaseModel):
    """jd_policy_check: requirements that screen on a protected trait rather than on the job."""

    flags: Annotated[list[FoundFlag], Field(max_length=10)] = []
