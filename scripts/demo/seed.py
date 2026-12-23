"""Seed a demo workspace through the API: one open listing with candidates at every stage, and one closed listing
whose outcomes are released, so every screen (board, candidate reports, outcome, analytics) has something to show.

    pnpm seed:demo                          # against the local gateway (http://localhost:8080)
    DEMO_PASSWORD=... pnpm seed:demo -- --fresh --gateway https://...   # a hosted stack, production included

Everything goes through the public API, as the apps do, so the events fire and the analytics read models fill in.
It needs the backend and the Inngest dev server running (`pnpm dev:services` or `pnpm backend:up`) and works with
MODEL_PROVIDER=fake (seconds) or a real model (a few minutes, and it spends AI budget). The manager's email is
fixed, so a second run signs in and adds two more listings only if the plan allows; use --fresh for a new workspace.

A hosted stack needs DEMO_PASSWORD, because the default is public. Deadlines run from the seed: the take-home closes
after 5 days and the interview after 7, so seed at most a day or two before a demo.

The people are made up. Prints the sign-ins to use in a demo at the end.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from demo import client as api  # noqa: E402

BACKEND_JD = """Senior Backend Engineer, Payments

Northwind Pay is hiring a Senior Backend Engineer in Bengaluru to build payments infrastructure. You will design REST
APIs in Python (FastAPI), own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS
Nice to have: Kafka, payments or ledger experience."""

DESIGN_JD = """Product Designer, Merchant Dashboard

Northwind Pay is hiring a Product Designer in Bengaluru to own the merchant dashboard end to end: research with
merchants, flows and wireframes, high-fidelity UI in Figma, and working with engineers through launch.

Requirements:
- 3+ years designing web products
- A portfolio with shipped work and the reasoning behind it
- Comfortable running interviews and usability tests
Nice to have: fintech or B2B dashboards, a design system you helped build."""

STRONG = ["Senior Backend Engineer, 7 years",
          "Built REST APIs in Python with FastAPI for payments at 3k requests a second.",
          "Owned the PostgreSQL schema and data modelling for the ledger; tuned slow queries.",
          "Ran every service on AWS (ECS, RDS) with Docker and Terraform.",
          "Mentored two engineers and led the Kafka migration for payment events."]
MEDIUM = ["Backend Engineer, 4 years", "Built internal REST APIs in Python (Django) and some FastAPI.",
          "Wrote PostgreSQL queries and migrations for an orders service.",
          "Deployed to AWS with a platform team's help."]
WEAK = ["Frontend Engineer, 3 years", "Built React dashboards and design systems.",
        "Some Node.js APIs; no Python in production.", "Hosted side projects on Vercel."]
DESIGN = ["Product Designer, 5 years", "Shipped the merchant onboarding and payouts flows at a fintech.",
          "Ran merchant interviews and usability tests every sprint; Figma and a shared design system.",
          "Worked with engineers through launch and measured the change."]

APPROACH = """# Approach

The payments API is FastAPI on PostgreSQL, with an immutable ledger.

- Each payment request stores its idempotency key under a unique index.
- A retried payment with the same idempotency key replays the first response, so nobody pays twice.
- Payment rows are immutable: a refund is a new ledger row against the payment, never an update.

## Testing

- Tests cover each payment endpoint and the refund endpoint (tests/test_payments.py).
- A test sends a duplicate payment request and checks there is one ledger entry.
- A test refunds more than the payment and expects the refund to be refused with a 422.

## Trade-offs

- Trade-off: one database and no queue. The README explains when a queue becomes worth it.
- Trade-off: refunds are synchronous. The README explains the limits and when to move them to a job.
"""
# The take-home's rubric, as the builder would draft it from the JD.
TAKEHOME_RUBRIC = [
    {"id": "idempotency", "name": "Idempotent payments", "weight": 5,
     "description": "A retried payment request with the same idempotency key never pays twice"},
    {"id": "tests", "name": "Tests for payments and refunds", "weight": 4,
     "description": "Tests cover the payment endpoints, duplicates and refunds"},
    {"id": "tradeoffs", "name": "Trade-offs explained", "weight": 3,
     "description": "The README explains each trade-off and when it would change"},
]

TAKEHOME_BRIEF = """Build a small payments API in Python with PostgreSQL.

- POST /payments takes an idempotency key: the same key twice pays once.
- POST /payments/{id}/refund refuses to refund more than was paid.
- Tests for both, and a README that explains your trade-offs.

Keep it to about four hours. A clear small answer beats a large unfinished one."""

# The interview's focus areas and a strong candidate's typed answers (several sentences on each area).
BACKEND_FOCUS = ["Payments API idempotency", "Database query performance", "Mentoring engineers"]
ANSWERS = [
    "At my last job I designed the payouts API in FastAPI on PostgreSQL, so I have hands-on experience with payments. "
    "Each payments request carries an idempotency key stored with a unique index. A retry with the same idempotency "
    "key replays the first response instead of paying twice.",
    "When the ledger database queries slowed down I read the query plans first. I added a partial index on unsettled "
    "entries and moved the nightly reconciliation query to a replica. Query performance went from 800 ms to 90 ms "
    "at p95, and I kept a dashboard of database performance afterwards.",
    "Mentoring engineers is part of my job, and I have hands-on experience with it. I mentor by pairing with engineers "
    "on their first change in a new area, then reviewing. I write down decisions so the next engineers don't have "
    "to ask.",
]
DESIGN_FOCUS = ["Merchant onboarding flows", "Usability research", "Design system work"]
DESIGN_ANSWERS = [
    "I redesigned the merchant onboarding flows at a fintech and have hands-on experience shipping them. The "
    "onboarding flows dropped from nine screens to five. Merchant activation went up after we shipped the new flows.",
    "I run usability research every sprint: five merchant interviews and a usability test on a prototype. The "
    "research changed our payouts screen twice before launch.",
    "I helped build our design system in Figma with the engineers. Every design system component had a coded twin, "
    "so design system work saved each team a week per feature.",
]

# A second designer with less to show, so the closed listing has a clear order.
DESIGN_JUNIOR = ["Product Designer, 3 years", "Designed screens for a B2B invoicing dashboard in Figma.",
                 "Joined usability tests run by the research team.", "Handed designs to engineers for build."]
DESIGN_JUNIOR_ANSWERS = [
    "I worked on one step of the merchant onboarding flows, the document upload screen. My lead owned the rest.",
    "I have joined usability research sessions and taken notes. I haven't run one myself yet.",
    "We use a design system, and I pick components from it.",
]

GRAPHIC = ["Graphic Designer, 2 years", "Made brochures and social posts for retail clients.",
           "Uses Illustrator and Photoshop; learning web work in the evenings.",
           "Prepared print files and photo retouching for a catalogue twice a year."]

# (name, resume lines, how far they get) for the open listing. Each stage appears at least once.
OPEN = [
    ("Aarav Sharma", STRONG, "resume_waiting"),
    ("Diya Menon", MEDIUM, "resume_waiting"),
    ("Kabir Singh", WEAK, "stopped_resume"),
    ("Ishita Rao", STRONG, "takehome_invited"),
    ("Vivaan Gupta", STRONG, "takehome_scored"),
    ("Ananya Iyer", MEDIUM, "assessment_invited"),
    ("Reyansh Nair", STRONG, "assessment_in_progress"),
    ("Saanvi Kulkarni", STRONG, "assessment_scored"),
    ("Arjun Bose", STRONG, "interview_invited"),
    ("Meera Pillai", STRONG, "interview_scored"),
    ("Rohan Das", MEDIUM, "withdrawn"),
]
# The closed listing: resume, AI interview, outcome. Released.
CLOSED = [
    ("Nisha Verma", DESIGN, "interview_advanced"),
    ("Farhan Qureshi", DESIGN_JUNIOR, "interview_scored"),
    ("Pooja Hegde", GRAPHIC, "stopped_resume"),
    ("Tanvi Joshi", WEAK, "stopped_resume"),
]

# Resume criteria, as the builder would draft them from each JD.
BACKEND_CRITERIA = [
    {"id": "python", "name": "Python and FastAPI APIs", "weight": 5, "must_have": True},
    {"id": "postgres", "name": "PostgreSQL schema and data modelling", "weight": 4, "must_have": True},
    {"id": "aws", "name": "Running services on AWS", "weight": 3},
    {"id": "mentoring", "name": "Mentored engineers", "weight": 2},
    {"id": "kafka", "name": "Kafka or payments events", "weight": 1},
]
DESIGN_CRITERIA = [
    {"id": "product", "name": "Product designer shipping flows", "weight": 5, "must_have": True},
    {"id": "research", "name": "Usability tests and merchant interviews", "weight": 4},
    {"id": "system", "name": "Figma and a design system", "weight": 3},
    {"id": "fintech", "name": "Fintech or payouts", "weight": 2},
]

# A real model behind a queue can take minutes to score a stage when several arrive together.
STAGE_TIMEOUT = 420

ORDER = ["resume_analysis", "take_home", "online_assessment", "ai_interview"]


# Who to sign in as in the candidate app during a demo, and what each one shows.
SHOW = {"Arjun Bose": "invited to the AI interview", "Ishita Rao": "take-home to do",
        "Nisha Verma": "shortlisted, outcome released", "Pooja Hegde": "not selected, feedback released"}

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def is_local(gateway: str) -> bool:
    return urlparse(gateway).hostname in LOCAL_HOSTS


def email_for(name: str, tag: str) -> str:
    return f"{name.lower().replace(' ', '.')}.{tag}@example.com"


def resume(name: str, lines: list[str]) -> list[str]:
    handle = name.lower().replace(" ", ".")
    return [name, f"{handle}@example.com | +91 98450 {abs(hash(name)) % 100000:05d}", *lines,
            "Education: B.Tech, 2016"]


async def advance(m: api.Session, listing_id: str, app_id: str, node: str) -> None:
    row = await api.wait_for_stage(m, listing_id, app_id, node, timeout=STAGE_TIMEOUT)
    # A real model can score a made-up answer under the threshold; the audit note then says it was the team's call.
    agrees = row["current"].get("recommendation") == "advance"
    await api.decide(m, listing_id, [app_id], "advance", "Meets the bar for this stage" if agrees else
                     "Strong in the other stages, so we want to see more despite this score")


async def walk(http: httpx.AsyncClient, m: api.Session, listing_id: str, pipeline: list[str], name: str,
               lines: list[str], target: str, tag: str) -> str:
    """Apply as a new candidate and take them as far as `target` says."""
    c = await api.sign_up(http, "candidate", name, email=email_for(name, tag))
    app = await api.apply(c, listing_id, resume(name, lines))
    app_id = app["id"]
    if target == "withdrawn":
        await api.wait_for_stage(m, listing_id, app_id, "resume_analysis", timeout=STAGE_TIMEOUT)
        await c.call("POST", f"/v1/application/applications/mine/{app_id}/withdraw", "withdraw")
        return target
    if target == "resume_waiting":
        await api.wait_for_stage(m, listing_id, app_id, "resume_analysis", timeout=STAGE_TIMEOUT)
        return target
    if target == "stopped_resume":
        await api.wait_for_stage(m, listing_id, app_id, "resume_analysis", timeout=STAGE_TIMEOUT)
        await api.decide(m, listing_id, [app_id], "stop", "Not enough of the core skills for this role")
        return target
    careful = lines is not MEDIUM
    answers = DESIGN_ANSWERS if lines is DESIGN else DESIGN_JUNIOR_ANSWERS if lines is DESIGN_JUNIOR else ANSWERS
    stage, state = target.split("_", 1)
    node = {"takehome": "take_home", "assessment": "online_assessment", "interview": "ai_interview"}[stage]
    for prev in pipeline[: pipeline.index(node)]:
        await advance(m, listing_id, app_id, prev)
        nxt = pipeline[pipeline.index(prev) + 1]
        if nxt != node:
            await do_stage(c, app_id, nxt, finish=True, careful=careful, answers=answers)
    if state == "invited":
        return target
    await do_stage(c, app_id, node, finish=state != "in_progress", careful=careful, answers=answers)
    if state != "in_progress":
        await api.wait_for_stage(m, listing_id, app_id, node, timeout=STAGE_TIMEOUT)
    if state == "advanced":  # to the outcome, so they are suggested for the shortlist when the listing closes
        await advance(m, listing_id, app_id, node)
    return target


async def do_stage(c: api.Session, app_id: str, node: str, finish: bool, careful: bool = True,
                   answers: list[str] = ANSWERS) -> None:
    """Take a stage as a candidate. A careful candidate reads every option and picks the fullest answer."""
    if node == "take_home":
        await api.hand_in_takehome(c, app_id, APPROACH)
    elif node == "online_assessment":
        await api.take_assessment(c, app_id, submit=finish, careful=careful)
    elif node == "ai_interview":
        await api.take_interview(c, app_id, answers, end=finish)


async def seed(gateway: str, fresh: bool, hold_outcomes: bool = False) -> None:
    started = time.monotonic()
    tag = uuid.uuid4().hex[:6]
    async with httpx.AsyncClient(base_url=gateway, timeout=60) as http:
        email = f"demo-{tag}@northwind.example" if fresh else "demo@northwind.example"
        m = await api.sign_up(http, "manager", "Priya Raman", email=email, workspace="Northwind Pay")
        print(f"manager {email} signed in")

        backend = await api.create_listing(m, "Senior Backend Engineer, Payments", BACKEND_JD,
                                           criteria=BACKEND_CRITERIA, rubric=TAKEHOME_RUBRIC, brief=TAKEHOME_BRIEF,
                                           focus=BACKEND_FOCUS)
        print(f"published {backend['title']}")
        for i in range(0, len(OPEN), 4):  # a few at a time, as people really apply
            batch = OPEN[i: i + 4]
            done = await asyncio.gather(*(walk(http, m, backend["id"], ORDER, n, lines, t, tag)
                                          for n, lines, t in batch))
            for (n, _, _), t in zip(batch, done, strict=True):
                print(f"  {n}: {t}")

        design = await api.create_listing(m, "Product Designer, Merchant Dashboard", DESIGN_JD,
                                          drop=("take_home", "online_assessment"), criteria=DESIGN_CRITERIA,
                                          focus=DESIGN_FOCUS,
                                          seniority="mid")
        print(f"published {design['title']}")
        pipeline = ["resume_analysis", "ai_interview"]
        done = await asyncio.gather(*(walk(http, m, design["id"], pipeline, n, lines, t, tag)
                                      for n, lines, t in CLOSED))
        for (n, _, _), t in zip(CLOSED, done, strict=True):
            print(f"  {n}: {t}")
        await api.close(m, design["id"])
        report = await api.poll(lambda: m.call("GET", f"/v1/outcome/listings/{design['id']}", "outcome"),
                                lambda r: r["status"] in ("ready", "drafting") and r["candidates"],
                                timeout=STAGE_TIMEOUT, every=2, what="outcome report")
        # Shortlist the strongest interview (the team's call; the suggestion is only a suggestion).
        best = max((c for c in report["candidates"] if c["reached_final"]), key=lambda c: c["absolute"] or 0,
                   default=None)
        if best and best["decision"] != "shortlist":
            await m.call("PATCH", f"/v1/outcome/listings/{design['id']}/candidates/{best['application_id']}",
                         "decide outcome", json={"decision": "shortlist"})
        if hold_outcomes:
            print(f"closed {design['title']}, outcomes not released")
        else:
            await api.release_when_ready(m, design["id"], design["title"], timeout=STAGE_TIMEOUT)
            print(f"closed and released {design['title']}")
    secret = f"the password '{api.PASSWORD}'" if api.PASSWORD == api.DEFAULT_PASSWORD else "your DEMO_PASSWORD"
    print(f"\nDemo workspace ready in {time.monotonic() - started:.0f} s. Every account uses {secret}.")
    print(f"  Manager app    {email}")
    for name, why in SHOW.items():
        print(f"  Candidate app  {email_for(name, tag)}  ({why})")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--gateway", default="http://localhost:8080")
    p.add_argument("--fresh", action="store_true", help="a new manager and workspace instead of demo@northwind.example")
    p.add_argument("--hold-outcomes", action="store_true", help="leave the second listing's outcomes unreleased")
    args = p.parse_args([a for a in sys.argv[1:] if a != "--"])  # pnpm passes the -- through
    if not is_local(args.gateway) and api.PASSWORD == api.DEFAULT_PASSWORD:
        sys.exit("Set DEMO_PASSWORD for a stack that isn't local: the default password is public.")
    asyncio.run(seed(args.gateway.rstrip("/"), args.fresh, args.hold_outcomes))


if __name__ == "__main__":
    main()
