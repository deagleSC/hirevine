"""Offline mode: a rule-based `outcome_draft` when MODEL_PROVIDER=fake.

Local development, the e2e journeys and the eval harness check run without a model key. The responder reads the
prompt the graph built: strengths from the items marked strong or adequate (naming the criterion and the step),
areas to develop from the weak or missing ones, and an opening and closing that state the decision. Real feedback
needs a real MODEL_PROVIDER.
"""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel

from app.graphs.schemas import OutcomeDraft

_ITEM = re.compile(r"^\[([a-z]{2}:[\w-]+)\] (.+?) \| (.+?) \| (strong|adequate|weak|none)$", re.M)
_ROLE = re.compile(r"^Role: (.+)$", re.M)


def draft(messages: list[BaseMessage]) -> dict[str, Any]:
    text = str(messages[-1].content)
    role = _ROLE.search(text).group(1) if _ROLE.search(text) else "this role"  # type: ignore[union-attr]
    shortlisted = "Decision: SHORTLISTED" in text
    items = _ITEM.findall(text)
    good = [i for i in items if i[3] in ("strong", "adequate")]
    weak = [i for i in items if i[3] in ("weak", "none")]
    strengths = [{"text": f"Your {stage.lower()} showed clear {name.lower()}.", "refs": [ref]}
                 for ref, stage, name, _ in good[:3]]
    gaps = [{"text": f"Building more visible experience in {name.lower()} would strengthen future applications.",
             "refs": [ref]} for ref, _, name, _ in weak[:2]]
    if shortlisted:
        opening = f"Thank you for applying for {role}. We're glad to tell you that you've been shortlisted."
        closing = "The hiring team will be in touch soon about the next steps."
    else:
        opening = (f"Thank you for the time you gave to your application for {role}. We won't be moving forward "
                   "with it this time.")
        closing = "We appreciate your interest and wish you the best in your search."
    return {"opening": opening, "strengths": strengths, "gaps": gaps, "closing": closing}


def install() -> None:
    FakeChatModel.respond(OutcomeDraft, draft)
