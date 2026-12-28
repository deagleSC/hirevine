"""Offline mode for `pipeline_answer` when MODEL_PROVIDER=fake: plain rules over the same data the model sees,
so the assistant can be clicked through and tested without a model key. Not the product: real questions
need a real model."""

from __future__ import annotations

import json
import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel

from app.assistant.answer import PipelineAnswer
from app.assistant.snapshot import STAGE_NAMES

STAGE_WORDS = {
    "resume_analysis": r"resume|cv|screen",
    "take_home": r"take[\s-]?home|assignment",
    "online_assessment": r"assessment|\boa\b|test|quiz",
    "ai_interview": r"interview",
    "outcome": r"final|outcome|offer",
}
STATUS_TEXT = {"invited": "invited, not started", "in_progress": "in progress", "submitted": "being scored",
               "scored": "scored, waiting for your decision", "failed": "needs you to score it by hand",
               "missed": "missed the deadline", "advanced": "advanced", "stopped": "stopped",
               "withdrawn": "withdrawn"}


def _tag(text: str, tag: str) -> str:
    m = re.search(rf"<{tag}>(.*?)</{tag}>", text, re.S)
    return m.group(1).strip() if m else ""


def _where(c: dict[str, Any]) -> str:
    if c["status"] == "withdrawn":
        return "withdrew"
    stage = STAGE_NAMES.get(c.get("now_at", ""), "no step yet")
    status = STATUS_TEXT.get(c.get("now_status", ""), c.get("now_status", ""))
    s = c.get("stages", {}).get(c.get("now_at", ""), {})
    score = ""
    if "score" in s:
        score = f", score {s['score']}" + (f" (threshold {s['threshold']})" if "threshold" in s else "")
    return f"{stage}: {status}{score}"


def _line(c: dict[str, Any]) -> str:
    return f"- [[{c['id']}]]: {_where(c)}"


def respond(msgs: list[BaseMessage]) -> dict[str, Any]:
    data = str(msgs[1].content)
    rows: list[dict[str, Any]] = json.loads(_tag(data, "pipeline") or "[]")
    counts: dict[str, Any] = json.loads(_tag(data, "counts") or "{}")
    q = _tag(str(msgs[-1].content), "question").lower()
    active = [c for c in rows if c["status"] == "active"]

    named = [c for c in rows if re.search(rf"\b{c['id'].lower()}\b", q)]
    if named:
        out = []
        for c in named:
            stages = "; ".join(
                f"{STAGE_NAMES.get(k, k)} {v.get('score', '–')}"
                + (f"/{v['threshold']}" if "threshold" in v else "")
                + (f", AI suggests {v['ai_suggests']}" if "ai_suggests" in v else "")
                for k, v in c.get("stages", {}).items())
            out.append(f"[[{c['id']}]] is at {_where(c)}." + (f" Scores so far: {stages}." if stages else ""))
        return {"answer": "\n\n".join(out)}

    if re.search(r"wait|need.*\b(me|us|you)\b|decide|decision|action|review|stuck", q):
        mine = [c for c in active if c.get("waiting_on") == "you"]
        if not mine:
            return {"answer": "No candidates are awaiting your decision."}
        return {"answer": f"{len(mine)} awaiting your decision:\n\n" + "\n".join(_line(c) for c in mine)}

    if re.search(r"withdr", q):
        gone = [c for c in rows if c["status"] == "withdrawn"]
        return {"answer": "No candidates have withdrawn." if not gone else
                f"{len(gone)} withdrawn:\n\n" + "\n".join(f"- [[{c['id']}]]" for c in gone)}

    stage = next((t for t, pat in STAGE_WORDS.items() if re.search(pat, q)), None)
    if re.search(r"top|best|highest|strongest|ranked|rank", q):
        key = stage or "resume_analysis"
        scored = sorted((c for c in active if "score" in c.get("stages", {}).get(key, {})),
                        key=lambda c: -c["stages"][key]["score"])[:5]
        if not scored:
            return {"answer": f"No candidate has a {STAGE_NAMES[key].lower()} score yet."}
        return {"answer": f"Highest {STAGE_NAMES[key].lower()} scores:\n\n" + "\n".join(
            f"- [[{c['id']}]]: {c['stages'][key]['score']}" for c in scored)}

    if stage:
        here = [c for c in active if c.get("now_at") == stage]
        if not here:
            return {"answer": f"No candidates are at {STAGE_NAMES[stage].lower()}."}
        return {"answer": f"{len(here)} at {STAGE_NAMES[stage].lower()}:\n\n" + "\n".join(_line(c) for c in here)}

    by_step = counts.get("active_by_current_step", {})
    lines = [f"- {STAGE_NAMES.get(k, k)}: {v}" for k, v in by_step.items()]
    waiting = counts.get("active_waiting_on", {}).get("you", 0)
    return {"answer": f"{counts.get('active', 0)} active candidates ({counts.get('withdrawn', 0)} withdrawn), "
                      f"{waiting} awaiting your decision.\n\n" + "\n".join(lines)
                      + "\n\nYou can ask who is awaiting your decision, who scored highest, "
                      "or about a candidate by name."}


def install() -> None:
    FakeChatModel.respond(PipelineAnswer, respond)
