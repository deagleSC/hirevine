"""The stage-run state machine (engineering design, Stage-run state machine).

| From                       | To          | Trigger                                              |
| (none)                     | submitted   | apply (the resume is the resume node's submission)   |
| (none)                     | invited     | the previous node advanced                           |
| invited                    | in_progress | stage.started: the candidate starts (OA; interview)   |
| invited, in_progress       | submitted   | stage.submitted: handed in, or the time ran out      |
| invited                    | missed      | the deadline passed (mark-missed-stages cron)        |
| invited, missed            | invited     | the manager extends a take-home's deadline (once)    |
| submitted, in_progress     | scored      | stage.scored                                         |
| submitted, in_progress     | failed      | stage.scored with needs_review (unreadable, model)   |
| failed, scored             | scored      | manager overrides the score                          |
| scored                     | advanced    | manager, or auto-advance when the node allows it     |
| scored, failed             | stopped     | manager only: auto-reject does not exist             |
| any open state             | withdrawn   | candidate withdraws or deletes the account           |
| invited, missed            | stopped     | the listing closed before the candidate started      |
"""

from __future__ import annotations

from typing import Any, Literal

from hirevine_core.errors import Problem
from hirevine_pipeline.definition import NODE_LABELS, PipelineDefinition

Status = Literal["invited", "in_progress", "submitted", "scored", "failed", "missed", "advanced", "stopped",
                 "withdrawn"]
OPEN: tuple[str, ...] = ("invited", "in_progress", "submitted", "scored", "failed", "missed")
TERMINAL: tuple[str, ...] = ("advanced", "stopped", "withdrawn")

ALLOWED: dict[str, set[str]] = {
    "invited": {"invited", "in_progress", "submitted", "missed", "stopped", "withdrawn"},
    "in_progress": {"submitted", "scored", "failed", "withdrawn"},
    "submitted": {"scored", "failed", "withdrawn"},
    "scored": {"scored", "advanced", "stopped", "withdrawn"},
    "failed": {"scored", "stopped", "withdrawn"},
    "missed": {"invited", "stopped", "withdrawn"},
}

# Nodes whose deadline the manager can extend, and how many times per candidate.
EXTENDABLE = {"take_home"}
MAX_EXTENSIONS = 1

# Default days a candidate has for a node once invited, when the node has no setting of its own.
DEFAULT_DEADLINE_DAYS = {"ai_interview": 7}


def check(current: str, new: str) -> None:
    if new not in ALLOWED.get(current, set()):
        raise Problem(409, "bad_transition", f"A {label_status(current)} stage cannot become {label_status(new)}")


def label_status(status: str) -> str:
    return status.replace("_", " ")


def minutes_needed(node: Any) -> int | None:
    """How long the stage takes the candidate, when the pipeline says."""
    hours = getattr(node, "effort_hours", None)
    if hours:
        return int(hours) * 60
    return getattr(node, "time_limit_minutes", None) or getattr(node, "duration_minutes", None)


def stage_snapshot(definition: dict[str, Any]) -> list[dict[str, Any]]:
    """What the application keeps of the pipeline version it applied under: order, thresholds, switches."""
    out = []
    for n in PipelineDefinition.model_validate(definition).nodes:
        days = getattr(n, "deadline_days", None) or getattr(n, "window_days", None) or DEFAULT_DEADLINE_DAYS.get(n.type)
        out.append({"type": n.type, "threshold": getattr(n, "threshold", None),
                    "auto_advance": bool(getattr(n, "auto_advance", False)), "deadline_days": days,
                    "minutes": minutes_needed(n)})
    return out


def node_of(stages: list[dict[str, Any]], node_type: str) -> dict[str, Any]:
    for s in stages:
        if s["type"] == node_type:
            return s
    raise KeyError(node_type)


def threshold_of(stages: list[dict[str, Any]], node_type: str) -> int | None:
    return next((s.get("threshold") for s in stages if s["type"] == node_type), None)


def next_node(stages: list[dict[str, Any]], node_type: str) -> dict[str, Any] | None:
    types = [s["type"] for s in stages]
    i = types.index(node_type)
    return stages[i + 1] if i + 1 < len(stages) else None


def recommend(score: float, threshold: int | None) -> Literal["advance", "stop"]:
    """At or above the node's threshold: recommended to advance. Never acted on without a person, unless the
    manager switched auto-advance on for that node."""
    return "advance" if score >= (threshold if threshold is not None else 60) else "stop"


# ---- what a candidate sees -----------------------------------------------------------------------


def candidate_status(run_status: str, node_type: str, released: bool = False) -> tuple[str, str]:
    """(state, words) for the candidate's tracker. A stop is not shown until outcomes are released: stopped
    candidates keep seeing "Under review" and get their decision and feedback with everyone else."""
    if run_status == "withdrawn":
        return "withdrawn", "Withdrawn"
    if node_type == "outcome":
        return ("done", "Decision released") if released else ("waiting", "Final decision when the role closes")
    if released and run_status in ("stopped", "scored", "failed", "missed", "invited", "in_progress", "submitted"):
        return "done", "Ended here"
    if run_status in ("invited", "in_progress"):
        return "action", "Action required" if run_status == "invited" else "In progress"
    if run_status == "advanced":
        return "done", "Completed"
    if run_status == "missed":
        return "missed", "Deadline passed"
    return "review", "Under review"


def node_label(node_type: str) -> str:
    return NODE_LABELS.get(node_type, node_type)
