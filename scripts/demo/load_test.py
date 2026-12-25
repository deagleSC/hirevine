"""Load test from the engineering design's Phase 8: 200 applicants on one listing, then 5 AI interviews at once.

    pnpm load-test                                  # local stack (http://localhost:8080)
    pnpm load-test -- --applicants 200 --interviews 5 --concurrency 25 --out load.json
    pnpm load-test -- --gateway https://<preview>   # a preview stack; never production

What it does, all through the public API:

1. A manager (invited by the admin from `pnpm seed`) publishes a listing whose pipeline is
   resume analysis, AI interview, outcome.
2. `--applicants` candidates sign up and apply, `--concurrency` at a time (each uploads a PDF resume first).
3. One more candidate applies and must be refused: the free plan's cap is 200 applicants a listing.
4. It waits until every resume is analysed, then advances `--interviews` of them.
5. Those candidates run typed interviews at the same time (six answers each, then end), and it waits for the scores.

It prints latency percentiles per call, errors, the time from applying to a scored resume, and the gates below,
and exits non-zero if a gate fails. Gates: no 5xx, every applicant admitted and analysed, the extra applicant
refused, p95 apply under 3 s, p95 interview turn under 8 s, every interview scored. With MODEL_PROVIDER=fake it
measures the platform (database, events, services); with a real model it also measures the provider.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from demo import client as api  # noqa: E402
from demo.seed import ANSWERS, BACKEND_JD, MEDIUM, STRONG, resume  # noqa: E402

TURN_ANSWERS = [*ANSWERS, *ANSWERS]  # six answers


def pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    return round(s[min(len(s) - 1, max(0, round(p / 100 * len(s)) - 1))], 3)


async def run(args: argparse.Namespace) -> dict[str, Any]:
    timing = api.Timing()
    limits = httpx.Limits(max_connections=args.concurrency * 2, max_keepalive_connections=args.concurrency * 2)
    async with httpx.AsyncClient(base_url=args.gateway, timeout=60, limits=limits) as http:
        m = await api.sign_up(http, "manager", "Load Test", organisation=f"Load test {int(time.time())}")
        listing = await api.create_listing(m, "Senior Backend Engineer, Payments", BACKEND_JD,
                                           drop=("take_home", "online_assessment"))
        lid = listing["id"]
        print(f"listing {lid} published", flush=True)

        sem = asyncio.Semaphore(args.concurrency)
        applied_at: dict[str, float] = {}
        candidates: dict[str, api.Session] = {}
        failures: list[str] = []

        async def one(i: int) -> None:
            async with sem:
                try:
                    c = await api.sign_up(http, "candidate", f"Load Candidate {i}", timing=timing)
                    lines = resume(f"Load Candidate {i}", STRONG if i % 3 else MEDIUM)
                    app = await api.apply(c, lid, lines)
                    applied_at[app["id"]] = time.monotonic()
                    candidates[app["id"]] = c
                except Exception as exc:  # noqa: BLE001 - counted and reported
                    failures.append(f"{type(exc).__name__}: {exc}"[:300])

        t0 = time.monotonic()
        await asyncio.gather(*(one(i) for i in range(args.applicants)))
        apply_wall = time.monotonic() - t0
        print(f"{len(applied_at)} of {args.applicants} applied in {apply_wall:.1f} s ({len(failures)} failed)",
              flush=True)

        # One over the cap must be refused.
        extra_refused = None
        if args.applicants >= args.cap:
            try:
                c = await api.sign_up(http, "candidate", "One Too Many")
                await api.apply(c, lid, resume("One Too Many", STRONG))
                extra_refused = False
            except api.ApiError as exc:
                extra_refused = 400 <= exc.status < 500
                print(f"applicant {args.cap + 1} refused: {exc.status} {exc.body[:120]}", flush=True)

        # Every resume analysed: poll the board and note when each one was first seen scored.
        scored_at: dict[str, float] = {}

        async def all_scored() -> int:
            rows = (await api.board(m, lid))["rows"]
            now = time.monotonic()
            for r in rows:
                cur = r["current"]
                if cur and cur["node_type"] == "resume_analysis" and cur["status"] in ("scored", "failed"):
                    scored_at.setdefault(r["application_id"], now)
            return len(scored_at)
        with contextlib.suppress(TimeoutError):
            await api.poll(all_scored, lambda n: n >= len(applied_at), timeout=args.timeout, every=2,
                           what="every resume analysed")
        to_scored = [scored_at[a] - applied_at[a] for a in scored_at if a in applied_at]
        print(f"{len(scored_at)} resumes analysed", flush=True)

        # Five interviews at the same time.
        chosen = list(candidates)[: args.interviews]
        await api.decide(m, lid, chosen, "advance", "Load test: everyone moves on")
        turn_times: list[float] = []

        async def interview(app_id: str) -> str:
            c = candidates[app_id]
            s = await api.interview(c, app_id)
            s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/start", "start interview",
                             json={"mode": "typed"})
            for text in TURN_ANSWERS:
                if s["status"] != "in_progress" or s["current_question"] is None:
                    break
                t = time.perf_counter()
                s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/answers", "interview turn",
                                 json={"question": s["current_question"], "text": text})
                turn_times.append(time.perf_counter() - t)
            if s["status"] == "in_progress":
                s = await c.call("POST", f"/v1/interview/sessions/{s['id']}/end", "end interview")
            return str(s["status"])
        t1 = time.monotonic()
        statuses = await asyncio.gather(*(interview(a) for a in chosen), return_exceptions=True)
        interview_wall = time.monotonic() - t1
        interview_errors = [repr(s)[:300] for s in statuses if isinstance(s, BaseException)]

        async def interviews_scored() -> int:
            rows = {r["application_id"]: r for r in (await api.board(m, lid))["rows"]}
            return sum(1 for a in chosen if rows[a]["current"]["node_type"] == "ai_interview"
                       and rows[a]["current"]["status"] in ("scored", "failed"))
        try:
            n_scored = await api.poll(interviews_scored, lambda n: n >= len(chosen), timeout=args.timeout, every=2,
                                      what="interviews scored")
        except TimeoutError:
            n_scored = await interviews_scored()

    calls = {name: {"n": len(v), "p50": pct(v, 50), "p95": pct(v, 95), "max": round(max(v), 3),
                    "errors": timing.errors.get(name, 0)} for name, v in sorted(timing.calls.items())}
    server_errors = sum(timing.errors.values())
    apply_p95 = calls.get("apply", {}).get("p95", 0.0)
    gates = {
        "every applicant admitted": len(applied_at) == args.applicants and not failures,
        "every resume analysed": len(scored_at) >= len(applied_at),
        "applicant over the cap refused": extra_refused is not False,
        "p95 apply under 3 s": apply_p95 < 3.0,
        "p95 interview turn under 8 s": pct(turn_times, 95) < 8.0,
        "every interview scored": n_scored == len(chosen) and not interview_errors,
        "no failed calls": server_errors == 0,
    }
    return {
        "gateway": args.gateway, "applicants": args.applicants, "concurrency": args.concurrency,
        "interviews": args.interviews,
        "apply_wall_seconds": round(apply_wall, 1), "applied": len(applied_at), "failures": failures[:10],
        "extra_applicant_refused": extra_refused,
        "seconds_from_apply_to_scored": {"p50": pct(to_scored, 50), "p95": pct(to_scored, 95),
                                         "max": round(max(to_scored), 1) if to_scored else None},
        "interview_wall_seconds": round(interview_wall, 1),
        "interview_turn_seconds": {"n": len(turn_times), "p50": pct(turn_times, 50), "p95": pct(turn_times, 95),
                                   "mean": round(statistics.mean(turn_times), 3) if turn_times else None},
        "interviews_scored": n_scored, "interview_errors": interview_errors,
        "calls": calls, "gates": gates, "passed": all(gates.values()),
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--gateway", default="http://localhost:8080")
    p.add_argument("--applicants", type=int, default=200)
    p.add_argument("--cap", type=int, default=200, help="the plan's applicant cap, to check the next one is refused")
    p.add_argument("--interviews", type=int, default=5)
    p.add_argument("--concurrency", type=int, default=25)
    p.add_argument("--timeout", type=float, default=600, help="seconds to wait for analyses and scores")
    p.add_argument("--out", help="also write the report as JSON here")
    args = p.parse_args([a for a in sys.argv[1:] if a != "--"])
    args.gateway = args.gateway.rstrip("/")
    report = asyncio.run(run(args))
    print(json.dumps(report, indent=2))
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=2) + "\n")
    for gate, ok in report["gates"].items():
        print(f"{'PASS' if ok else 'FAIL'}  {gate}")
    sys.exit(0 if report["passed"] else 1)


if __name__ == "__main__":
    main()
