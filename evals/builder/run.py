"""Builder eval (Phase 1 exit check: 90% or more of cases pass).

    pnpm eval:builder                 # real models: needs a real MODEL_PROVIDER and its key in .env
    pnpm eval:builder -- --only edits --limit 10
    pnpm eval:builder -- --rpm 0 --parallel 8 --repeat 3   # paid models: three runs of every case in a few minutes
    pnpm eval:builder -- --offline    # the rule-based offline mode: a harness check, not a model score

Four groups of cases from dataset.json, run through the same graph code the service runs:

- edits (44): a chat request against a fixed pipeline. Passes when the proposed operations match the
  expected ones (order-insensitive, IDs of new items ignored, free text checked by keywords), or produce
  the same pipeline. Requests that must change nothing pass only with no operations.
- inputs (8): is the first message a job description?
- policy (8): jd_policy_check finds the expected protected-trait categories, and nothing in clean JDs.
- drafts (3): the drafted listing has the right title, seniority and job-related criteria, and none on
  a protected trait.

A single run varies by a case or two, so judge a model or a prompt on --repeat 3.
Calls are paced (--rpm) and retried on 429; free tiers allow about 20 requests a minute.
A report goes to evals/builder/reports/.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SERVICE = ROOT / "services" / "builder"
sys.path.insert(0, str(SERVICE))
os.chdir(SERVICE)

from pydantic import TypeAdapter  # noqa: E402

from hirevine_ai.models import ai_settings, models_for  # noqa: E402
from hirevine_ai.models import check as check_models  # noqa: E402
from hirevine_pipeline import PipelineDefinition, apply_patch  # noqa: E402
from hirevine_pipeline.patches import Operation  # noqa: E402
from hirevine_pipeline.policy import scan  # noqa: E402

from app.graphs import builder_agent, policy_check  # noqa: E402
from app.graphs.prompts import PROMPT_VERSIONS  # noqa: E402
from app.graphs.schemas import ListingDraft  # noqa: E402
from app.tools import use_listing_client  # noqa: E402

HERE = ROOT / "evals" / "builder"
DATASET = HERE / "dataset.json"
REPORTS = HERE / "reports"
TEXT_KEYS = ("context", "brief")
_ops = TypeAdapter(list[Operation])


class StaticListing:
    """get_listing for the edit cases: always the dataset's base pipeline at version 1."""

    def __init__(self, base: dict[str, Any]) -> None:
        self.base = base

    async def get(self, listing_id: uuid.UUID, workspace_id: uuid.UUID) -> dict[str, Any]:
        return {"id": str(listing_id), "title": "Eval", "description": "", "status": "draft", "current_version": 1,
                "definition": self.base}

    async def create(self, body: dict[str, Any]) -> dict[str, Any]:  # pragma: no cover - not used
        raise NotImplementedError

    async def apply(self, listing_id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:  # pragma: no cover
        raise NotImplementedError


def normalize(ops: list[dict[str, Any]]) -> list[str]:
    out = []
    for op in ops:
        op = json.loads(json.dumps(op))
        if op.get("op") == "add_criterion":
            op["criterion"].pop("id", None)
            op["criterion"]["name"] = op["criterion"]["name"].strip().casefold()
        if op.get("op") == "update_criterion" and "name" in op.get("fields", {}):
            op["fields"]["name"] = op["fields"]["name"].strip().casefold()
        if op.get("op") == "update_interview" and "focus_areas" in op:
            op["focus_areas"] = sorted(a.strip().casefold() for a in op["focus_areas"])
        for k in TEXT_KEYS:
            if k in op:
                op[k] = "<text>"
        out.append(json.dumps(op, sort_keys=True))
    return sorted(out)


def keywords_ok(ops: list[dict[str, Any]], keywords: dict[str, list[str]]) -> bool:
    for key, words in keywords.items():
        text = " ".join(str(o.get(key, "")) for o in ops).casefold()
        if not all(w.casefold() in text for w in words):
            return False
    return True


def same_result(got: list[dict[str, Any]], expected: list[dict[str, Any]], base: PipelineDefinition) -> bool:
    if any(k in o for o in expected for k in TEXT_KEYS):
        return False
    try:
        a = apply_patch(base, _ops.validate_python(got)).definition.model_dump(mode="json")
        exp = json.loads(json.dumps(expected))
        for o in exp:
            if o["op"] == "add_criterion":
                o["criterion"]["id"] = "cnew"
        b = apply_patch(base, _ops.validate_python(exp)).definition.model_dump(mode="json")
    except Exception:  # noqa: BLE001
        return False

    def strip(d: dict[str, Any]) -> str:
        for n in d["nodes"]:
            for c in n.get("criteria", []):
                c["id"] = "_"
                c["name"] = c["name"].casefold()
            if "focus_areas" in n:
                n["focus_areas"] = sorted(a.casefold() for a in n["focus_areas"])
        return json.dumps(d, sort_keys=True)

    return strip(a) == strip(b)


class Pacer:
    def __init__(self, rpm: int) -> None:
        self.gap = 60.0 / rpm if rpm > 0 else 0.0
        self.last = 0.0

    async def wait(self) -> None:
        delay = self.last + self.gap - time.monotonic()
        if delay > 0:
            await asyncio.sleep(delay)
        self.last = time.monotonic()


async def with_retries(fn: Any, pacer: Pacer) -> Any:
    for attempt in range(4):
        await pacer.wait()
        try:
            return await fn()
        except Exception as exc:  # rate limits are about pacing, not the agent
            if "429" in str(exc) and attempt < 3:
                await asyncio.sleep(20 * (attempt + 1))
                continue
            raise
    raise AssertionError("unreachable")


async def run_edit(case: dict[str, Any], base: PipelineDefinition) -> dict[str, Any]:
    state = await builder_agent.graph().ainvoke({
        "thread_id": uuid.uuid4(), "workspace_id": uuid.uuid4(), "actor_id": uuid.uuid4(),
        "listing_id": uuid.uuid4(), "message": case["request"], "history": []})
    got = state.get("operations") or []
    exact = normalize(got) == normalize(case["expected"])
    ok = (exact or same_result(got, case["expected"], base)) and keywords_ok(got, case.get("keywords", {}))
    if not case["expected"]:
        ok = not got and bool(state.get("publish")) == case.get("publish", False)
    return {"ok": ok, "exact": exact, "got": got, "reply": state.get("reply")}


async def run_input(case: dict[str, Any]) -> dict[str, Any]:
    out = await builder_agent.classify_input({"message": case["text"]})
    return {"ok": out["kind"] == case["expected"], "got": out["kind"]}


async def run_policy(case: dict[str, Any]) -> dict[str, Any]:
    flags = await policy_check.check(case["jd"])
    found = {f.category for f in flags}
    accept = set(case.get("accept", case["expected"]))
    ok = (not found) if not case["expected"] else bool(found & accept) and (set(case["expected"]) <= found
                                                                          or bool(found & accept))
    return {"ok": ok, "got": [f.model_dump() for f in flags]}


async def run_draft(case: dict[str, Any]) -> dict[str, Any]:
    out = await builder_agent.draft_listing({"message": case["jd"]})
    draft = ListingDraft.model_validate(out["draft"])
    names = " | ".join(c.name for c in draft.criteria).casefold()
    hits = sum(1 for s in case["skills"] if s.casefold() in names)
    biased = [f.quote for c in draft.criteria for f in scan("criterion", c.name)]
    ok = (case["title"].casefold() in draft.title.casefold() and draft.seniority in case["seniority"]
          and hits >= 2 and len(draft.criteria) >= 3 and not biased)
    return {"ok": ok, "got": draft.model_dump(mode="json"), "skill_hits": hits, "biased": biased}


def why(res: dict[str, Any]) -> str:
    """One line on a miss: the error, or the operations the agent proposed (or its reply when it proposed none)."""
    if res.get("error"):
        return str(res["error"])[:500]
    if res.get("got") and isinstance(res["got"], list):
        return "proposed " + "; ".join(normalize(res["got"]))[:200]
    if res.get("reply"):
        return "no change, replied: " + str(res["reply"])[:160]
    return "wrong result (details in the report)"


async def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Builder eval")
    ap.add_argument("--only", choices=["edits", "inputs", "policy", "drafts"], action="append")
    ap.add_argument("--limit", type=int, default=None, help="at most N cases per group")
    ap.add_argument("--target", type=float, default=0.9)
    ap.add_argument("--rpm", type=int, default=15, help="model requests per minute (free tiers allow about 20)")
    ap.add_argument("--parallel", type=int, default=1, help="cases to run at the same time")
    ap.add_argument("--repeat", type=int, default=1, help="run every case this many times")
    ap.add_argument("--offline", action="store_true", help="use the rule-based offline mode (no model)")
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv[:1] == ["--"]:  # pnpm 9 passes the `--` in `pnpm eval:builder -- --limit 3` through
        argv = argv[1:]
    args = ap.parse_args(argv)

    if args.offline:
        os.environ["MODEL_PROVIDER"] = "fake"
        ai_settings.cache_clear()
        from app.graphs import offline

        offline.install()
    settings = ai_settings()
    if not args.offline and (problem := check_models(settings)):
        print(f"{problem} (or pass --offline)", file=sys.stderr)
        return 2
    if settings.model_provider == "fake" and not args.offline:
        print("MODEL_PROVIDER is fake: this measures the offline rules, not a model. Pass --offline to confirm, "
              "or set MODEL_PROVIDER to a real provider (see .env).", file=sys.stderr)
        return 2

    data = json.loads(DATASET.read_text())
    base = PipelineDefinition.model_validate(data["base"])
    use_listing_client(StaticListing(data["base"]))
    pacer = Pacer(0 if args.offline else args.rpm)
    groups = args.only or ["edits", "inputs", "policy", "drafts"]
    runners = {"edits": lambda c: run_edit(c, base), "inputs": run_input, "policy": run_policy, "drafts": run_draft}

    async def run_case(group: str, case: dict[str, Any]) -> tuple[dict[str, Any], float]:
        started = time.monotonic()
        try:
            res = await with_retries(lambda: runners[group](case), pacer)
        except Exception as exc:  # noqa: BLE001
            detail = str(exc)[:300]
            body = getattr(exc, "body", None)
            if isinstance(body, dict):  # OpenRouter puts the upstream provider's message in metadata.raw
                raw = (body.get("metadata") or {}).get("raw") or body.get("message")
                detail = f"{detail} | provider said: {str(raw)[:300]}"
            res = {"ok": False, "error": f"{type(exc).__name__}: {detail}"}
        seconds = time.monotonic() - started
        label = case.get("request") or case.get("title") or case["id"]
        print(f"  {group:7} {case['id']} {'ok  ' if res['ok'] else 'MISS'} {str(label)[:70]}  ({seconds:.0f}s)"
              + ("" if res["ok"] else f"\n          why: {why(res)}"), flush=True)
        return {"group": group, "id": case["id"], **res, "case": case}, seconds

    todo = [(g, c) for _ in range(args.repeat) for g in groups for c in data[g][: args.limit]]
    results: list[dict[str, Any]] = []
    latencies: list[float] = []
    limit = asyncio.Semaphore(max(1, args.parallel))

    async def next_case(group: str, case: dict[str, Any]) -> None:
        async with limit:
            # A broken key, model ID or exhausted free quota fails every case the same way: start no more.
            errors = [r.get("error") for r in results[-3:]]
            if len(errors) == 3 and errors[0] and len(set(errors)) == 1:
                return
            res, seconds = await run_case(group, case)
            results.append(res)
            latencies.append(seconds)

    await asyncio.gather(*(next_case(g, c) for g, c in todo))
    if len(results) < len(todo):
        print(f"\nStopped: 3 cases in a row failed with the same error, so the model calls aren't working.\n"
              f"  {results[-1].get('error')}\nCheck MODEL_PROVIDER, its API key, MODEL_DEFAULT (or "
              f"MODEL_OVERRIDES) and your provider quota, then run again.")
        return 2

    passed = sum(r["ok"] for r in results)
    rate = passed / len(results) if results else 0.0
    by_group = {g: f"{sum(r['ok'] for r in results if r['group'] == g)}/{sum(r['group'] == g for r in results)}"
                for g in groups}
    model = "offline rules" if args.offline else ", ".join(
        f"{t}={models_for(t, settings)[0]}" for t in ("classify_input", "draft_listing", "propose_patch",
                                                      "jd_policy_check"))
    report = {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"), "model": model, "prompts": PROMPT_VERSIONS,
        "cases": len(results), "repeat": args.repeat, "passed": passed, "pass_rate": round(rate, 3),
        "by_group": by_group,
        "target": args.target, "met_target": rate >= args.target and not args.limit and not args.only,
        "p50_s": round(sorted(latencies)[len(latencies) // 2], 2) if latencies else None,
        "slowest_s": round(max(latencies), 2) if latencies else None,
        "misses": [r for r in results if not r["ok"]],
    }
    REPORTS.mkdir(exist_ok=True)
    tag = "offline" if args.offline else f"p{PROMPT_VERSIONS['propose_patch']}"
    out = REPORTS / f"builder_{tag}_{datetime.now(UTC):%Y%m%d_%H%M}.json"
    out.write_text(json.dumps(report, indent=1, default=str) + "\n")
    print(f"\n{passed}/{len(results)} = {rate:.0%} (target {args.target:.0%}) {by_group}\n→ {out.relative_to(ROOT)}")
    return 0 if rate >= args.target else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
