"""A small client for the running stack, through the gateway, as the apps use it: sign up, create and publish a
listing, apply with a PDF resume, decide on the board, hand in each stage, close and release. Shared by the demo
seed (scripts/demo/seed.py) and the load test (scripts/demo/load_test.py). Dev and staging tooling, not product
code: every call is a public API call a user could make."""

from __future__ import annotations

import asyncio
import os
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx

# Every account the seed and the load test make. The default is public (it's in this repository), so the seed
# asks for DEMO_PASSWORD on any stack that isn't local.
DEFAULT_PASSWORD = "correct horse battery"
PASSWORD = os.environ.get("DEMO_PASSWORD") or DEFAULT_PASSWORD


def pdf(lines: list[str]) -> bytes:
    """A one-page PDF with real text (the screening service reads it), built here so no binary fixture is needed."""
    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    text = "\n".join(["BT", "/F1 10 Tf", "14 TL", "40 800 Td", *[f"({esc(x)}) Tj T*" for x in lines], "ET"])
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        "/Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(text.encode('latin1'))} >>\nstream\n{text}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = "%PDF-1.4\n"
    offsets = []
    for i, o in enumerate(objects):
        offsets.append(len(out.encode("latin1")))
        out += f"{i + 1} 0 obj\n{o}\nendobj\n"
    xref = len(out.encode("latin1"))
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    out += "".join(f"{n:010d} 00000 n \n" for n in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return out.encode("latin1")


class ApiError(RuntimeError):
    def __init__(self, method: str, path: str, resp: httpx.Response) -> None:
        super().__init__(f"{method} {path} -> {resp.status_code}: {resp.text[:300]}")
        self.status = resp.status_code
        self.body = resp.text


@dataclass
class Timing:
    """Latency per call name, for the load test's report."""

    calls: dict[str, list[float]] = field(default_factory=dict)
    errors: dict[str, int] = field(default_factory=dict)

    def add(self, name: str, seconds: float, ok: bool) -> None:
        self.calls.setdefault(name, []).append(seconds)
        if not ok:
            self.errors[name] = self.errors.get(name, 0) + 1


class Session:
    """One signed-in user."""

    def __init__(self, http: httpx.AsyncClient, token: str, user: dict[str, Any], timing: Timing | None = None,
                 email: str = ""):
        self.http, self.token, self.user, self.timing, self.email = http, token, user, timing, email

    @property
    def id(self) -> str:
        return str(self.user["id"])

    async def call(self, method: str, path: str, name: str | None = None, *, ok: tuple[int, ...] = (200, 201, 204),
                   **kw: Any) -> Any:
        headers = {"authorization": f"Bearer {self.token}"}
        if method in ("POST", "PUT", "PATCH"):
            headers["idempotency-key"] = str(uuid.uuid4())
        started = time.perf_counter()
        resp = await self.http.request(method, path, headers=headers, **kw)
        if resp.status_code == 401 and self.email:  # access tokens last 15 minutes, and a real model can take longer
            again = await self.http.post("/v1/identity/sign-in", json={"email": self.email, "password": PASSWORD})
            if again.status_code != 200:
                raise ApiError("POST", "/v1/identity/sign-in", again)
            self.token = again.json()["access_token"]
            headers["authorization"] = f"Bearer {self.token}"
            resp = await self.http.request(method, path, headers=headers, **kw)
        if self.timing is not None:
            self.timing.add(name or f"{method} {path}", time.perf_counter() - started, resp.status_code in ok)
        if resp.status_code not in ok:
            raise ApiError(method, path, resp)
        return resp.json() if resp.content else None


def admin_account() -> dict[str, str]:
    """The Hirevine admin who invites the organisations a script makes: ADMIN_EMAIL and ADMIN_PASSWORD, or the local
    one from `pnpm seed`."""
    return {"email": os.environ.get("ADMIN_EMAIL") or "admin@example.com",
            "password": os.environ.get("ADMIN_PASSWORD") or "Hirevine!234"}


async def invite_organisation(http: httpx.AsyncClient, organisation: str, email: str) -> str:
    """Hiring accounts open only from an invite. Returns the code for a new organisation's first admin."""
    r = await http.post("/v1/identity/sign-in", json=admin_account())
    if r.status_code != 200:
        raise RuntimeError("An admin has to invite the new organisation, and couldn't sign in. Run `pnpm seed` for the "
                           f"local one, or set ADMIN_EMAIL and ADMIN_PASSWORD. ({r.status_code}: {r.text[:200]})")
    r = await http.post("/v1/admin/invites", json={
        "organisation": organisation, "email": email, "listings": 2, "expires_in_days": 7, "reason": "Demo data",
    }, headers={"authorization": f"Bearer {r.json()['access_token']}", "idempotency-key": str(uuid.uuid4())})
    if r.status_code != 201:
        raise ApiError("POST", "/v1/admin/invites", r)
    return str(r.json()["code"])


async def sign_up(http: httpx.AsyncClient, role: str, name: str, email: str | None = None,
                  organisation: str | None = None, timing: Timing | None = None) -> Session:
    """A candidate, or an organisation's first admin (`organisation`), who is invited first."""
    known = email is not None
    email = email or f"{role}-{uuid.uuid4().hex[:10]}@example.com"
    body: dict[str, Any] = {"email": email, "password": PASSWORD, "display_name": name, "role": role}
    if organisation:
        if known:  # already there (a second seed run)
            r = await http.post("/v1/identity/sign-in", json={"email": email, "password": PASSWORD})
            if r.status_code == 200:
                return Session(http, r.json()["access_token"], r.json()["user"], timing, email)
        body["invite_code"] = await invite_organisation(http, organisation, email)
    started = time.perf_counter()
    r = await http.post("/v1/identity/sign-up", json=body)
    if r.status_code == 409:
        r = await http.post("/v1/identity/sign-in", json={"email": email, "password": PASSWORD})
    if timing is not None:
        timing.add("sign up", time.perf_counter() - started, r.status_code in (200, 201))
    if r.status_code not in (200, 201):
        raise ApiError("POST", "/v1/identity/sign-up", r)
    data = r.json()
    return Session(http, data["access_token"], data["user"], timing, email)


async def poll(fn: Any, until: Any, *, timeout: float = 120, every: float = 1.0, what: str = "") -> Any:
    deadline = time.monotonic() + timeout
    while True:
        value = await fn()
        if until(value):
            return value
        if time.monotonic() > deadline:
            raise TimeoutError(f"timed out waiting for {what or 'the stack'}")
        await asyncio.sleep(every)


# ---- manager ----------------------------------------------------------------------------------------------------


def summary_of(description: str) -> str:
    """The job card's text: the first paragraph after the title line."""
    parts = [p for p in description.split("\n\n") if p.strip()]
    return " ".join((parts[1] if len(parts) > 1 else parts[0]).split())[:280]


async def create_listing(m: Session, title: str, description: str, *, drop: tuple[str, ...] = (),
                         criteria: list[dict[str, Any]] | None = None, rubric: list[dict[str, Any]] | None = None,
                         brief: str = "", focus: list[str] | None = None,
                         location: str = "Bengaluru", seniority: str | None = "senior") -> dict[str, Any]:
    """A listing from the form with the five default steps, minus any node types in `drop`, with the resume
    criteria, take-home brief and rubric, and interview focus areas given (the builder would normally draft these
    from the JD; the form leaves placeholders), then published."""
    listing = await m.call("POST", "/v1/listing/listings", "create listing",
                           json={"title": title, "description": description, "location": location,
                                 "seniority": seniority, "summary": summary_of(description)})
    if drop or criteria or rubric or focus:
        definition = dict(listing["pipeline"]["definition"])
        definition["nodes"] = [n for n in definition["nodes"] if n["type"] not in drop]
        for node in definition["nodes"]:
            if node["type"] == "resume_analysis" and criteria:
                node["criteria"] = criteria
            if node["type"] == "take_home" and rubric:
                node["rubric"] = rubric
                node["brief"] = brief
                node["effort_hours"] = 4
            if node["type"] == "ai_interview" and focus:
                node["focus_areas"] = focus
        saved = await m.call("PUT", f"/v1/listing/listings/{listing['id']}/pipeline", "save pipeline",
                             json={"base_version": listing["current_version"], "definition": definition})
        listing = saved["listing"]
    for flag in (listing.get("policy") or {}).get("open", []):
        listing = await m.call("POST", f"/v1/listing/listings/{listing['id']}/policy/confirm", "confirm flag",
                               json={"key": flag["key"], "reason": "A genuine requirement of the role."})
    return await m.call("POST", f"/v1/listing/listings/{listing['id']}/publish", "publish")


async def candidates(m: Session, listing_id: str) -> list[dict[str, Any]]:
    """Everyone who applied, as the candidates table shows them."""
    rows: list[dict[str, Any]] = []
    page = 1
    while True:
        body = await m.call("GET", f"/v1/application/listings/{listing_id}/candidates?sort=oldest&page_size=100"
                                   f"&page={page}", "candidates")
        rows += body["items"]
        if page * 100 >= body["total"]:
            return rows
        page += 1


async def row_for(m: Session, listing_id: str, application_id: str) -> dict[str, Any]:
    body = await m.call("GET", f"/v1/application/listings/{listing_id}/candidates?ids={application_id}", "candidates")
    return body["items"][0]


async def wait_for_stage(m: Session, listing_id: str, application_id: str, node_type: str,
                         statuses: tuple[str, ...] = ("scored", "failed"), timeout: float = 120) -> dict[str, Any]:
    async def get() -> dict[str, Any]:
        return await row_for(m, listing_id, application_id)
    return await poll(get, lambda r: r["current"] and r["current"]["node_type"] == node_type
                      and r["current"]["status"] in statuses, timeout=timeout, what=f"{node_type} {statuses}")


async def decide(m: Session, listing_id: str, application_ids: list[str], action: str, note: str) -> Any:
    body: dict[str, Any] = {"action": action, "application_ids": application_ids, "note": note}
    return await m.call("POST", f"/v1/application/listings/{listing_id}/decisions", f"decide {action}", json=body)


async def close(m: Session, listing_id: str) -> Any:
    return await m.call("POST", f"/v1/listing/listings/{listing_id}/close", "close listing", json={"mode": "stop"})


async def release_when_ready(m: Session, listing_id: str, title: str, timeout: float = 180) -> Any:
    async def get() -> dict[str, Any]:
        return await m.call("GET", f"/v1/outcome/listings/{listing_id}/summary", "outcome summary")
    await poll(get, lambda r: r["status"] == "ready", timeout=timeout, every=2, what="outcome drafts")
    return await m.call("POST", f"/v1/outcome/listings/{listing_id}/release", "release",
                        json={"confirm_title": title})


# ---- candidate --------------------------------------------------------------------------------------------------


async def apply(c: Session, listing_id: str, resume_lines: list[str]) -> dict[str, Any]:
    body = pdf(resume_lines)
    start = await c.call("POST", "/v1/screening/resumes", "resume upload url",
                         json={"filename": "resume.pdf", "size_bytes": len(body), "content_type": "application/pdf"})
    up = start["upload"]
    t0 = time.perf_counter()
    put = await c.http.request(up["method"], up["url"], headers=up.get("headers") or {}, content=body)
    if c.timing is not None:
        c.timing.add("resume upload", time.perf_counter() - t0, put.status_code < 300)
    if put.status_code >= 300:
        raise ApiError(up["method"], "upload", put)
    resume = await c.call("POST", f"/v1/screening/resumes/{start['resume']['id']}/complete", "resume complete")

    async def ready() -> dict[str, Any]:
        mine = await c.call("GET", "/v1/screening/resumes/mine", "resumes")
        mine = mine["items"] if isinstance(mine, dict) else mine  # the list is moving to {"items": [...]}
        return next((r for r in mine if r["id"] == resume["id"]), resume)
    if resume["status"] != "ready":
        await poll(ready, lambda r: r["status"] == "ready", timeout=60, every=0.5, what="resume ready")
    return await c.call("POST", "/v1/application/applications", "apply", json={
        "listing_id": listing_id, "resume_id": resume["id"],
        "consent": {"ai_processing": True, "version": "2026-12-ai-processing-v1"},
        "current_ctc_lpa": 24, "expected_ctc_lpa": 32, "notice_period_days": 30, "current_city": "Bengaluru",
        "willing_to_relocate": True})


async def hand_in_takehome(c: Session, application_id: str, markdown: str) -> Any:
    th = await poll(lambda: c.call("GET", f"/v1/assessment/takehomes/by-application/{application_id}", "take-home",
                                   ok=(200, 404)),
                    lambda r: r is not None and "id" in r, timeout=60, what="take-home")
    data = markdown.encode()
    target = await c.call("POST", f"/v1/assessment/takehomes/{th['id']}/uploads", "take-home upload url",
                          json={"filename": "approach.md", "size_bytes": len(data)})
    up = target["upload"]
    put = await c.http.request(up["method"], up["url"], headers=up.get("headers") or {}, content=data)
    if put.status_code >= 300:
        raise ApiError(up["method"], "upload", put)
    return await c.call("POST", f"/v1/assessment/takehomes/{th['id']}/document", "take-home hand in",
                        json={"key": target["key"], "filename": "approach.md"})


async def assessment(c: Session, application_id: str) -> dict[str, Any]:
    return await poll(lambda: c.call("GET", f"/v1/assessment/attempts/by-application/{application_id}", "attempt",
                                     ok=(200, 404)),
                      lambda r: r is not None and "id" in r and r["status"] != "preparing", timeout=90,
                      what="assessment")


OPEN_ANSWER = ("I would measure and profile before changing anything, then narrow the cause with logs, metrics and "
               "tracing.\nI would name a concrete approach, explain the trade-off and why it matters, and test the "
               "result.\nIf I made a mistake I would describe its impact honestly, explain what I learned, and add "
               "tests to prevent it.")


async def answer_key(m: Session, listing_id: str) -> dict[str, dict[str, Any]]:
    """The listing's question pool by question id, as the hiring team sees it, so a strong made-up candidate can
    answer the questions a real model wrote."""
    pool = await m.call("GET", f"/v1/assessment/listings/{listing_id}/pool", "question pool")
    return {q["id"]: q for q in pool["questions"]}


def strong_answer(q: dict[str, Any], seq: int, key: dict[str, Any]) -> dict[str, Any]:
    """Right on most questions but not all: every sixth multiple choice is wrong, and an open answer leaves out the
    last rubric point."""
    if q["kind"] == "mcq":
        right = key["answer_index"]
        return {"choice": (right + 1) % len(q["options"]) if seq % 6 == 0 else right}
    points = key["rubric"]
    return {"text": "\n".join(points[:-1] if len(points) > 1 else points) or OPEN_ANSWER}


async def take_assessment(c: Session, application_id: str, submit: bool = True, careful: bool = False,
                          key: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    """Answer every question. With the answer key, a strong candidate's answers. Without it, a careful candidate
    picks the fullest option and writes a structured answer; otherwise the first option and one line."""
    a = await assessment(c, application_id)
    a = await c.call("POST", f"/v1/assessment/attempts/{a['id']}/start", "start assessment")
    answers = []
    for seq, q in enumerate(a["questions"], start=1):
        if key and q["id"] in key:
            answers.append({"question_id": q["id"], "seq": seq, **strong_answer(q, seq, key[q["id"]])})
        elif q["kind"] == "mcq":
            options = q.get("options") or []
            pick = max(range(len(options)), key=lambda i: len(options[i])) if careful and options else 0
            answers.append({"question_id": q["id"], "seq": seq, "choice": pick})
        else:
            answers.append({"question_id": q["id"], "seq": seq, "text": OPEN_ANSWER if careful else
                            "I would write a failing test first, read the error, and fix the smallest cause."})
    await c.call("PUT", f"/v1/assessment/attempts/{a['id']}/answers", "save answers", json={"answers": answers})
    if submit:
        a = await c.call("POST", f"/v1/assessment/attempts/{a['id']}/submit", "submit assessment")
    return a


async def interview(c: Session, application_id: str) -> dict[str, Any]:
    return await poll(lambda: c.call("GET", f"/v1/interview/sessions/by-application/{application_id}", "session",
                                     ok=(200, 404)),
                      lambda r: r is not None and "id" in r and r["status"] not in ("preparing",), timeout=90,
                      what="interview plan")


# What a made-up candidate can talk about: words that mark the topic in a question, and their answers on it.
Topic = tuple[tuple[str, ...], tuple[str, ...]]
MAX_ANSWERS = 16
MOVE_ON = "That covers what I did there."  # short, so the interviewer moves to the next topic


def pick_answer(question: str, topics: list[Topic], used: dict[int, int], last: int | None) -> tuple[int, str]:
    """The next unused answer on the topic the question is about (the current topic when it names none)."""
    q = question.lower()
    hits = [sum(q.count(w) for w in words) for words, _ in topics]
    best = max(range(len(topics)), key=lambda i: (hits[i], i == last, -i))
    said = topics[best][1]
    n = used.get(best, 0)
    used[best] = n + 1
    return best, said[n] if n < len(said) else MOVE_ON


async def take_interview(c: Session, application_id: str, topics: list[Topic], end: bool = True) -> dict[str, Any]:
    """Answer in writing until the interviewer closes, each question from the topic it is about."""
    s = await interview(c, application_id)
    s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/start", "start interview", json={"mode": "typed"})
    used: dict[int, int] = {}
    last: int | None = None
    for _ in range(MAX_ANSWERS):
        if s["status"] != "in_progress" or s["current_question"] is None:
            break
        asked = next(t["text"] for t in reversed(s["transcript"]) if t["speaker"] == "interviewer")
        asked = asked.rpartition("Let's begin.")[2]  # the greeting names the role, not the topic
        last, text = pick_answer(asked, topics, used, last)
        s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/answers", "interview answer",
                         json={"question": s["current_question"], "text": text})
    if end and s["status"] == "in_progress":
        s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/end", "end interview")
    return s
