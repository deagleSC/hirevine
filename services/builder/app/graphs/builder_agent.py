"""builder_agent: one chat turn in the listing builder.

First turn (no listing yet):
    classify_input → draft_listing → draft_pipeline → policy_check → create_listing → END
Later turns (the thread has a listing):
    load_listing → propose_patch → validate_patch (→ propose_patch once more on error) → END

The graph stops at the proposal: a pipeline change is applied only when the manager approves it, which
runs the `apply_pipeline_patch` tool from the approve endpoint (the interrupt-for-approval step). The
thread, its messages and its proposals are the conversation's state, kept in the builder schema, so a
turn needs no LangGraph checkpointer.
"""

from __future__ import annotations

import logging
import re
import uuid
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from pydantic import TypeAdapter

from hirevine_ai.models import structured
from hirevine_pipeline import NODE_LABELS, PatchError, PipelineDefinition, apply_patch, describe
from hirevine_pipeline.definition import (
    AiInterviewNode,
    Criterion,
    OnlineAssessmentNode,
    OutcomeNode,
    ResumeAnalysisNode,
    RubricItem,
    TakeHomeNode,
)
from hirevine_pipeline.patches import Operation

from app.graphs import policy_check, prompts
from app.graphs.schemas import CriterionDraft, InputKind, ListingDraft, PatchProposal
from app.tools import BUILDER_TOOLS

if TYPE_CHECKING:
    from langgraph.graph import StateGraph
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger("hirevine.builder")

MIN_JD_CHARS = 120
MAX_ATTEMPTS = 2
_ops = TypeAdapter(list[Operation])

#: What the manager sees while each step runs.
STEP_LABELS: dict[str, str] = {
    "classify_input": "Reading your message",
    "draft_listing": "Drafting the listing",
    "draft_pipeline": "Building the five-step pipeline",
    "policy_check": "Checking the JD for biased requirements",
    "create_listing": "Saving the draft",
    "load_listing": "Loading the pipeline",
    "propose_patch": "Working out the change",
    "validate_patch": "Checking the change against the pipeline rules",
}


class TurnState(TypedDict, total=False):
    # Input
    thread_id: uuid.UUID
    workspace_id: uuid.UUID
    actor_id: uuid.UUID
    listing_id: uuid.UUID | None
    message: str
    document: str  # the job description from an attached file; without one, the message is the JD
    history: list[dict[str, str]]
    pending_change: bool
    # First turn
    kind: str
    draft: dict[str, Any]
    definition: dict[str, Any]
    flags: list[dict[str, Any]]
    created: dict[str, Any]
    # Edit turns
    listing: dict[str, Any]
    operations: list[dict[str, Any]]
    changes: list[str]
    diff: list[dict[str, Any]]
    error: str | None
    attempts: int
    publish: bool
    # Output
    reply: str


# ---- first turn -------------------------------------------------------------------------------


def job_description(state: TurnState) -> str:
    return (state.get("document") or state["message"]).strip()


def everything_said(state: TurnState) -> str:
    """The JD with whatever the manager wrote beside the file, which can say what the JD doesn't."""
    if state.get("document") and state["message"].strip():
        return f"{state['document'].strip()}\n\n{state['message'].strip()}"
    return job_description(state)


#: The manager is watching the chat. Answers usually take 2 seconds and drafts 5, so one that takes far longer is a
#: stuck host, and asking again is faster than waiting for it.
CHAT_DEADLINE_S = 15
DRAFT_DEADLINE_S = 30


async def classify_input(state: TurnState) -> TurnState:
    text = job_description(state)
    if len(text) < MIN_JD_CHARS:
        return {"kind": "not_job_description",
                "reply": "Paste the job description you're hiring for (the responsibilities and requirements), "
                         "and I'll draft the listing and a five-step hiring pipeline from it."}
    model = structured("classify_input", InputKind, deadline_s=CHAT_DEADLINE_S)
    out: InputKind = await model.ainvoke(prompts.classify_messages(text))
    reply = out.reply or ("That does not appear to be a job description. Paste the full job description and I'll draft "
                          "the listing and its hiring pipeline.")
    return {"kind": out.kind, "reply": reply if out.kind != "job_description" else ""}


_WORD = re.compile(r"[a-z]{3,}")
_RULE = re.compile(r"^\W*(?:no|never|avoid|don.t|do not|use only|only use)\s", re.I)
_PROMPT_WORDS = set(_WORD.findall(prompts.DRAFT.casefold()))


def is_our_rule(name: str, jd: str) -> bool:
    """True when a drafted criterion is one of the drafting instructions ("Use only JD info", "Hiring pipeline")
    and not a skill. A model sometimes copies them, and applicants would then be scored on them. Anything the
    JD says, or that shares a word of its own with the JD, is a real criterion."""
    words = set(_WORD.findall(name.casefold()))
    if name.casefold() in jd.casefold() or (words - _PROMPT_WORDS) & set(_WORD.findall(jd.casefold())):
        return False
    return bool(_RULE.match(name)) or bool(words) and words <= _PROMPT_WORDS


async def draft_listing(state: TurnState) -> TurnState:
    jd = everything_said(state)
    model = structured("draft_listing", ListingDraft, deadline_s=DRAFT_DEADLINE_S)
    out: ListingDraft = await model.ainvoke(prompts.draft_messages(jd))
    if copied := [c.name for c in out.criteria if is_our_rule(c.name, jd)]:
        log.warning("draft_listing copied %d of its instructions into the criteria; drafting again", len(copied))
        out = await model.ainvoke(prompts.draft_messages(jd, copied))
    focus = [f for f in out.interview_focus_areas if not is_our_rule(f, jd)] or [out.title]
    criteria = ([c for c in out.criteria if not is_our_rule(c.name, jd)]
                or [CriterionDraft(name=f, must_have=False) for f in focus])
    return {"draft": out.model_copy(update={"criteria": criteria, "interview_focus_areas": focus})
            .model_dump(mode="json")}


def assemble(draft: ListingDraft) -> PipelineDefinition:
    """The five default nodes, filled in from the draft. Pure, so evals and tests call it directly."""
    seen: set[str] = set()
    criteria: list[Criterion] = []
    for c in draft.criteria:
        if c.name.casefold() in seen:
            continue
        seen.add(c.name.casefold())
        criteria.append(Criterion(id=f"c{len(criteria) + 1}", name=c.name, weight=c.weight, must_have=c.must_have))
    rubric = [RubricItem(id=f"r{i + 1}", name=r.name, weight=r.weight, description=r.description)
              for i, r in enumerate(draft.take_home_rubric)]
    focus = list(dict.fromkeys(draft.interview_focus_areas))[:8]
    return PipelineDefinition(nodes=[
        ResumeAnalysisNode(criteria=criteria),
        TakeHomeNode(brief=draft.take_home_brief, rubric=rubric),
        OnlineAssessmentNode(difficulty=draft.assessment_difficulty),
        AiInterviewNode(focus_areas=focus),
        OutcomeNode(),
    ])


def draft_pipeline(state: TurnState) -> TurnState:
    return {"definition": assemble(ListingDraft.model_validate(state["draft"])).model_dump(mode="json")}


async def check_policy(state: TurnState) -> TurnState:
    flags = await policy_check.check(job_description(state), "description")
    return {"flags": [f.model_dump() for f in flags]}


async def create_listing(state: TurnState) -> TurnState:
    draft = ListingDraft.model_validate(state["draft"])
    created = await BUILDER_TOOLS.call("create_listing_draft", {
        "workspace_id": state["workspace_id"], "actor_id": state["actor_id"], "thread_id": state["thread_id"],
        "title": draft.title, "summary": draft.summary, "description": job_description(state),
        "location": draft.location, "seniority": draft.seniority, "definition": state["definition"],
        "policy_flags": state.get("flags", []),
    }, workspace_id=state["workspace_id"], actor_id=state["actor_id"])
    return {"created": created.model_dump(mode="json"), "reply": draft_reply(draft, state)}


def draft_reply(draft: ListingDraft, state: TurnState) -> str:
    defn = PipelineDefinition.model_validate(state["definition"])
    where = ", ".join(p for p in (draft.seniority, draft.location) if p)
    oa: Any = defn.node("online_assessment")
    interview: Any = defn.node("ai_interview")
    lines = [
        f"Here is a draft for **{draft.title}**{f' ({where})' if where else ''}. The pipeline has five stages: "
        f"resume analysis against {len(defn.node('resume_analysis').criteria)} criteria, a take-home assignment, a "
        f"{oa.time_limit_minutes}-minute online assessment, a {interview.duration_minutes}-minute AI interview, "
        "then the outcome.",
        "Tell me what to change, such as “remove the take-home assignment”, or edit any stage directly.",
    ]
    n = len(state.get("flags", []))
    if n:
        lines.append(f"**{n} {'line' if n == 1 else 'lines'} may exclude candidates on a "
                     "protected characteristic.** "
                     f"Take the suggested wording for {'it' if n == 1 else 'each'}, or keep it with a justification, "
                     "before you publish.")
    return "\n\n".join(lines)


# ---- edit turns -------------------------------------------------------------------------------


async def load_listing(state: TurnState) -> TurnState:
    listing = await BUILDER_TOOLS.call("get_listing", {"workspace_id": state["workspace_id"],
                                                       "listing_id": state["listing_id"]},
                                       workspace_id=state["workspace_id"], actor_id=state["actor_id"])
    return {"listing": listing.model_dump(mode="json"), "attempts": 0, "error": None}


async def propose_patch(state: TurnState) -> TurnState:
    listing = state["listing"]
    model = structured("propose_patch", PatchProposal, deadline_s=CHAT_DEADLINE_S)
    out: PatchProposal = await model.ainvoke(prompts.patch_messages(
        listing["definition"], state["message"], state.get("history", []), state.get("error")))
    if out.publish and not out.operations:
        return {"operations": [], **publish_reply(state), "attempts": state.get("attempts", 0) + 1}
    if not out.on_topic:  # never answer it, whatever the model wrote in reply
        return {"operations": [], "reply": OFF_TOPIC, "attempts": state.get("attempts", 0) + 1}
    return {"operations": [o.model_dump(mode="json", exclude_none=True) for o in out.operations],
            "reply": out.reply, "attempts": state.get("attempts", 0) + 1}


def publish_reply(state: TurnState) -> TurnState:
    """The manager is happy with the draft: show the publish checklist in the chat. The assistant never
    publishes by itself; the manager presses Publish."""
    if state.get("pending_change"):
        return {"publish": False, "reply": "A suggested change above is not applied yet. Apply or discard "
                                           "it first, then ask me to publish."}
    if state["listing"].get("can_publish", True):
        return {"publish": True, "reply": "The listing is ready. Publish it below to open applications."}
    return {"publish": True, "reply": "The following items are required before the listing can be published."}


OFF_TOPIC = ("I cannot help with that here. I can only change this listing and its hiring pipeline, "
             "for example “set the online assessment to 45 minutes” or “add Kafka as a nice-to-have”.")


REMOVAL_WORDS = re.compile(
    r"\b(drop|remove|removing|skip|delete|scrap|cut|ditch|omit|exclude|eliminate|without|get rid|leave out|"
    r"leave off|take out|(?:do not|don't|dont|doesn't|no longer|not|never) (?:need|want|use|require)|no need)\b", re.I)


#: "Only keep the interview" asks to remove the other steps without a removal word. A number after it is a
#: setting ("I only want 30 questions"), not a choice of steps.
KEEP_ONLY = re.compile(
    r"\b(?:(?:only|just) (?:keep|want|need|use|have|do)|keep (?:only|just)|nothing (?:else )?(?:but|except))\b(?! *\d)"
    r"|\b(?:only|just) the [\w\s-]{0,40}?\b(?:step|stage|node|round)s?\b", re.I)

#: How managers name the optional steps.
STEP_WORDS: dict[str, str] = {
    "take_home": r"take[\s-]?home|assignment|home\s?work",
    "online_assessment": r"\boa\b|online assessment|assessment|\btest\b|quiz",
    "ai_interview": r"interview",
}


def keeps_only(request: str) -> set[str]:
    """The optional steps a "keep only…" request names, or none when it isn't one."""
    if not KEEP_ONLY.search(request):
        return set()
    return {node for node, words in STEP_WORDS.items() if re.search(words, request, re.I)}


def unrequested_removal(ops: list[dict[str, Any]], request: str) -> bool:
    """A small model sometimes answers a settings request with remove_node. Removing a step is the one change
    that is costly to get wrong, so it only goes through when the manager's words ask for a removal, or ask to
    keep only other steps."""
    removed = {o.get("node") for o in ops if o.get("op") == "remove_node"}
    if not removed or REMOVAL_WORDS.search(request):
        return False
    if KEEP_ONLY.search(request):
        return bool(removed & keeps_only(request))
    return True


def validate_patch(state: TurnState) -> TurnState:
    """Dry-run the operations on the current pipeline: the manager is only shown changes that apply."""
    ops = state.get("operations") or []
    if not ops:
        return {"error": None, "changes": [], "diff": []}
    if unrequested_removal(ops, state["message"]):
        return {"error": "remove_node is only for a request to drop or remove a step; this request asks for a "
                         "different change, so use the matching add_ or update_ operation instead"}
    base = PipelineDefinition.model_validate(state["listing"]["definition"])
    try:
        parsed = _ops.validate_python(ops)
        result = apply_patch(base, parsed)
    except PatchError as exc:
        return {"error": f"operation {exc.index}: {exc.message}"}
    except ValueError as exc:
        return {"error": str(exc)[:300]}
    if not result.diff:
        return {"error": None, "operations": [], "changes": [], "diff": []}
    return {"error": None, "changes": [describe(o, base) for o in parsed],
            "diff": [d.model_dump(mode="json") for d in result.diff]}


def after_validate(state: TurnState) -> str:
    if state.get("error") and state.get("attempts", 0) < MAX_ATTEMPTS:
        return "retry"
    return "done"


def give_up(state: TurnState) -> TurnState:
    if state.get("error"):
        return {"operations": [], "changes": [], "diff": [],
                "reply": "I could not turn that into a change the pipeline allows. Try naming the step and the value, "
                         "for example “set the online assessment to 45 minutes”."}
    return {}


# ---- graph ------------------------------------------------------------------------------------


def start(state: TurnState) -> str:
    return "load_listing" if state.get("listing_id") else "classify_input"


def after_classify(state: TurnState) -> str:
    from langgraph.graph import END

    return "draft_listing" if state.get("kind") == "job_description" else END


def build() -> StateGraph:
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(TurnState)
    g.add_node("classify_input", classify_input)
    g.add_node("draft_listing", draft_listing)
    g.add_node("draft_pipeline", draft_pipeline)
    g.add_node("policy_check", check_policy)
    g.add_node("create_listing", create_listing)
    g.add_node("load_listing", load_listing)
    g.add_node("propose_patch", propose_patch)
    g.add_node("validate_patch", validate_patch)
    g.add_node("give_up", give_up)
    g.add_conditional_edges(START, start, ["classify_input", "load_listing"])
    g.add_conditional_edges("classify_input", after_classify, ["draft_listing", END])
    g.add_edge("draft_listing", "draft_pipeline")
    g.add_edge("draft_pipeline", "policy_check")
    g.add_edge("policy_check", "create_listing")
    g.add_edge("create_listing", END)
    g.add_edge("load_listing", "propose_patch")
    g.add_edge("propose_patch", "validate_patch")
    g.add_conditional_edges("validate_patch", after_validate, {"retry": "propose_patch", "done": "give_up"})
    g.add_edge("give_up", END)
    return g


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build().compile()


def node_label(node: str) -> str:
    return STEP_LABELS.get(node, NODE_LABELS.get(node, node))



