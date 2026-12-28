"""Offline mode: rule-based answers for the builder's model calls when MODEL_PROVIDER=fake.

Local development and the end-to-end tests run without a model key. Rather than the fake model's
placeholder values, these responders read the JD and simple requests ("drop the take-home", "make the
OA 45 minutes") with plain rules, so the whole flow can be clicked through and tested deterministically.
They are not the product: real drafting and editing need MODEL_PROVIDER=openrouter.
"""

from __future__ import annotations

import json
import re
from typing import Any

from langchain_core.messages import BaseMessage

from hirevine_ai.fake import FakeChatModel

from app.graphs.builder_agent import KEEP_ONLY, STEP_WORDS, keeps_only
from app.graphs.schemas import InputKind, ListingDraft, PatchProposal, PolicyFindings

SKILLS = ["Python", "Java", "Go", "Golang", "Rust", "C++", "TypeScript", "JavaScript", "React", "Next.js", "Node.js",
          "Django", "FastAPI", "Flask", "Spring", "Kotlin", "Swift", "Flutter", "React Native", "PostgreSQL", "MySQL",
          "MongoDB", "Redis", "Kafka", "SQL", "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "GraphQL",
          "REST APIs", "Microservices", "System design", "Machine learning", "Data pipelines", "Figma", "Excel",
          "Communication", "Stakeholder management", "Product management", "Sales", "B2B sales", "Recruiting"]
CITIES = ["Bengaluru", "Bangalore", "Mumbai", "Delhi", "New Delhi", "Gurugram", "Gurgaon", "Noida", "Hyderabad",
          "Chennai", "Pune", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "Remote"]
JD_WORDS = re.compile(r"responsibilit|requirement|qualification|experience|you will|we are (?:hiring|looking)|"
                      r"skills|role|must have|nice to have|about the job", re.I)
APPROVAL = re.compile(r"^(?:(?:ok|okay|great|perfect|nice|yes|yep|thanks)[,.! ]+)*"
                      r"(?:(?:it |this |that |all |everything )*looks (?:good|great|fine|perfect)(?: to me)?|"
                      r"lgtm|(?:please )?(?:publish|ship)(?: it| this)?(?: listing)?"
                      r"(?: now)?|go live)[.! ]*$", re.I)
PROTECTED = re.compile(r"\b(age|under \d\d|over \d\d|young|male|female|women|men|gender|married|religion|caste|"
                       r"nationalit|native speaker)\b", re.I)


def _human(messages: list[BaseMessage]) -> str:
    return str(messages[-1].content)


def _tag(text: str, tag: str) -> str:
    m = re.search(rf"<{tag}>\n?(.*?)\n?</{tag}>", text, re.S)
    return m.group(1).strip() if m else text


def classify(messages: list[BaseMessage]) -> dict[str, Any]:
    jd = _tag(_human(messages), "jd")
    if len(jd) >= 120 and len(JD_WORDS.findall(jd)) >= 2:
        return {"kind": "job_description", "reply": ""}
    return {"kind": "not_job_description",
            "reply": "That does not appear to be a job description. Paste the responsibilities and requirements, "
                     "and I'll draft the listing and its pipeline."}


def _title(jd: str) -> str:
    for line in jd.splitlines():
        line = re.sub(r"^(#+|job title:|title:|role:|position:)\s*", "", line.strip(), flags=re.I).strip(" *:-")
        if 2 <= len(line) <= 80 and not line.endswith("."):
            return line
    m = re.search(r"(?:hiring|looking for) an? ([A-Z][\w\s/-]{2,60}?)(?: to | who |[.,])", jd)
    return m.group(1).strip() if m else "New role"


def draft(messages: list[BaseMessage]) -> dict[str, Any]:
    jd = _tag(_human(messages), "jd")
    title = _title(jd)
    low = jd.lower()
    location = next((c for c in CITIES if c.lower() in low), "")
    years = [int(y) for y in re.findall(r"(\d{1,2})\+?\s*(?:-\s*\d+\s*)?years", low)]
    seniority = next((s for s, w in (("principal", "principal"), ("lead", "lead"), ("senior", "senior"),
                                     ("intern", "intern"), ("junior", "junior")) if w in title.lower()), None)
    if seniority is None and years:
        seniority = "senior" if max(years) >= 5 else "mid" if max(years) >= 2 else "junior"
    found = [s for s in SKILLS if re.search(rf"(?<![\w.]){re.escape(s.lower())}(?![\w])", low)]
    found = [s for s in found if not (s == "Go" and "golang" in low)][:6] or ["Relevant experience"]
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", " ".join(jd.split())) if len(s.split()) > 4]
    summary = " ".join(sentences[:2])[:600] or f"You'll join the team as {title}."
    top = found[0]
    return {
        "title": title, "location": location, "seniority": seniority, "summary": summary,
        "criteria": [{"name": s, "weight": 5 if i < 2 else 3, "must_have": i < 2} for i, s in enumerate(found)],
        "take_home_brief": f"Build a small, working project that uses {top} the way this role would: pick one "
                           "realistic feature from the job description, ship it with a short README covering your "
                           "decisions and trade-offs, and keep it to about 3 hours.",
        "take_home_rubric": [
            {"name": "Correctness", "weight": 4, "description": "It works and handles the obvious edge cases"},
            {"name": "Code quality", "weight": 3, "description": "Readable, tested where it matters"},
            {"name": "Trade-offs", "weight": 3, "description": "The README explains choices and limits"},
        ],
        "assessment_difficulty": "mixed",
        "interview_focus_areas": [*found[:2], "Problem solving"][:4],
    }


def _definition(text: str) -> dict[str, Any]:
    start = text.find("{")
    obj, _ = json.JSONDecoder().raw_decode(text[start:])
    return dict(obj)


def _node_in(text: str) -> str | None:
    for node, pattern in STEP_WORDS.items():
        if re.search(pattern, text, re.I):
            return node
    return None


def patch(messages: list[BaseMessage]) -> dict[str, Any]:
    human = _human(messages)
    request = _tag(human, "request")
    low = request.lower()
    defn = _definition(human)
    have = [n["type"] for n in defn["nodes"]]
    node = _node_in(low)
    ops: list[dict[str, Any]] = []
    if PROTECTED.search(low):
        return {"operations": [], "reply": "I cannot make that change: it would screen candidates on a protected "
                                           "trait rather than on the job."}
    if APPROVAL.match(request.strip()):
        return {"operations": [], "publish": True, "reply": "Ready to publish."}
    if KEEP_ONLY.search(low) and (keep := keeps_only(low)):
        ops = [{"op": "remove_node", "node": n} for n in STEP_WORDS if n in have and n not in keep]
        if ops:
            return {"operations": ops, "reply": "Here is the change. Resume analysis and the outcome always stay."}
    if re.search(r"\b(drop|remove|skip|delete|no more|get rid of|don't need)\b", low):
        if re.search(r"resume|outcome", low) and not node:
            return {"operations": [], "reply": "Resume analysis and the outcome are required, so they stay."}
        if node and node in have:
            ops.append({"op": "remove_node", "node": node})
    elif re.search(r"\b(add|bring back|include)\b", low) and node and node not in have:
        ops.append({"op": "add_node", "node": node})
    elif m := re.search(r"(\d{1,3})\s*(?:min|minutes)", low):
        minutes = int(m.group(1))
        if node == "ai_interview":
            ops.append({"op": "update_interview", "duration_minutes": minutes})
        elif node == "online_assessment":
            ops.append({"op": "update_assessment", "time_limit_minutes": minutes})
    elif m := re.search(r"(\d{1,2})\s*questions", low):
        ops.append({"op": "update_assessment", "question_count": int(m.group(1))})
    elif (m := re.search(r"(\d{1,2})\s*days", low)) and node == "take_home":
        ops.append({"op": "update_take_home", "deadline_days": int(m.group(1))})
    elif m := re.search(r"(?:threshold|cut-?off|pass mark|pass)\D{0,30}(\d{1,3})", low):
        target = node or ("resume_analysis" if "resume" in low else None)
        if target:
            ops.append({"op": "update_node", "node": target, "threshold": int(m.group(1))})
    elif node == "ai_interview" and (m := re.search(r"(?:probe|focus on|cover|ask about)\s+(.+?)[.!]?$", request,
                                                    re.I)):
        current = next(n for n in defn["nodes"] if n["type"] == "ai_interview")["focus_areas"]
        area = m.group(1).strip()[:80]
        ops.append({"op": "update_interview", "focus_areas": [*current, area[:1].upper() + area[1:]][:8]})
    if ops:
        return {"operations": ops, "reply": "Here is the change. Review it and apply it when it looks right."}
    if re.search(r"\b(harder|easier|tougher|stricter|better)\b", low):
        return {"operations": [], "reply": "Which step do you mean: the resume analysis threshold, the take-home, "
                                           "the online assessment or the AI interview?"}
    return {"operations": [], "reply": "I am running in offline mode, so I understand simple changes such as "
                                       "“remove the take-home”, “make the OA 45 minutes” or “interview should probe "
                                       "system design”. Set MODEL_PROVIDER=openrouter for full chat editing."}


def install() -> None:
    FakeChatModel.respond(InputKind, classify)
    FakeChatModel.respond(ListingDraft, draft)
    FakeChatModel.respond(PatchProposal, patch)
    FakeChatModel.respond(PolicyFindings, lambda _m: {"flags": []})
