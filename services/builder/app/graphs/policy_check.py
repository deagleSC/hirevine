"""jd_policy_check: find requirements in a JD that screen on a protected trait, and suggest neutral
wording. Rules and a model each find candidates; only flags whose quote really is in the JD survive
(the evidence check), so the manager is never shown a line the JD doesn't contain."""

from __future__ import annotations

from functools import lru_cache
from typing import TYPE_CHECKING, TypedDict

from hirevine_ai.models import structured
from hirevine_pipeline.policy import PolicyFlag, merge, quote_in, scan

from app.graphs import prompts
from app.graphs.schemas import PolicyFindings

if TYPE_CHECKING:
    from langgraph.graph import StateGraph
    from langgraph.graph.state import CompiledStateGraph


class PolicyState(TypedDict, total=False):
    field: str
    text: str
    rule_flags: list[PolicyFlag]
    model_flags: list[PolicyFlag]
    flags: list[PolicyFlag]


def find_by_rules(state: PolicyState) -> PolicyState:
    return {"rule_flags": scan(state.get("field", "description"), state["text"])}


async def find_by_model(state: PolicyState) -> PolicyState:
    found: PolicyFindings = await structured("jd_policy_check", PolicyFindings, deadline_s=20).ainvoke(
        prompts.policy_messages(state["text"]))
    return {"model_flags": [PolicyFlag(field=state.get("field", "description"), quote=f.quote, category=f.category,
                                       reason=f.reason, suggestion=f.suggestion, source="model",
                                       replacement=f.replacement)
                            for f in found.flags]}


def verify(state: PolicyState) -> PolicyState:
    """Keep only quotes that appear in the text. Rule flags come first: their wording is reviewed."""
    rules = state.get("rule_flags", [])
    norm = [" ".join(f.quote.casefold().split()) for f in rules]
    model = [f for f in state.get("model_flags", []) if quote_in(state["text"], f.quote)
             and not any(n in " ".join(f.quote.casefold().split()) or " ".join(f.quote.casefold().split()) in n
                         for n in norm)]
    return {"flags": merge(rules, model)}


def build() -> StateGraph:
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(PolicyState)
    g.add_node("find_by_rules", find_by_rules)
    g.add_node("find_by_model", find_by_model)
    g.add_node("verify", verify)
    g.add_edge(START, "find_by_rules")
    g.add_edge("find_by_rules", "find_by_model")
    g.add_edge("find_by_model", "verify")
    g.add_edge("verify", END)
    return g


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build().compile()


async def check(text: str, field: str = "description") -> list[PolicyFlag]:
    state = await graph().ainvoke({"field": field, "text": text})
    return list(state["flags"])
