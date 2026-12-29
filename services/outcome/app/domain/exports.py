"""Candidate reports to download: one PDF, a zip of PDFs, or a CSV of scores.

The facts come from the services that own them: who the candidate is and what was decided (application), the
evidence behind each score (screening, assessment, interview) and the scores and rank (this service). With names
hidden, the candidate is a number everywhere: the page, the quotes, the notes, the transcript and the file name.
"""

from __future__ import annotations

import asyncio
import csv
import io
import re
import unicodedata
import uuid
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from hirevine_core.db import Database
from hirevine_events import EventBus

from app.domain import report_pdf, reports, scores
from app.domain.clients import Services
from app.repo import exports as repo

KEEP_HOURS = 24
#: More than this at once is a list, not reports to read.
MAX_REPORTS = 50
_AT_ONCE = 6

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?<![\w.])\+?\d(?:[\s().-]?\d){9,13}(?!\w)")
_LINK = re.compile(r"\b(?:https?://|www\.|(?:linkedin|github|gitlab)\.com/)\S+", re.IGNORECASE)


@dataclass(frozen=True)
class Report:
    """One candidate's page, ready to lay out."""

    name: str
    listing: str
    company: str
    facts: list[str]
    figures: list[tuple[str, str, str]]  # label, value, detail
    stages: list[dict[str, Any]]
    evidence: list[dict[str, Any]] = field(default_factory=list)
    notes: list[dict[str, str]] = field(default_factory=list)
    transcript: list[dict[str, str]] = field(default_factory=list)


def code_name(application_id: str | uuid.UUID) -> str:
    """The same candidate keeps the same number in every export."""
    return f"Candidate {uuid.UUID(str(application_id)).hex[-6:].upper()}"


class Hider:
    """Takes the candidate's name and contact details out of text other people and models wrote."""

    def __init__(self, name: str, email: str, alias: str) -> None:
        self.alias = alias
        self.email = email
        # Whole words only, and initials stay: "A" would blank half of every sentence.
        parts = sorted({p for p in re.split(r"[\s.,]+", name) if len(p) > 1}, key=len, reverse=True)
        whole = [r"\s+".join(re.escape(p) for p in name.split())] if name.strip() else []
        words = whole + [re.escape(p) for p in parts]
        self.names = re.compile(rf"(?<!\w)(?:{'|'.join(words)})(?!\w)", re.IGNORECASE) if words else None

    def __call__(self, text: str) -> str:
        text = _LINK.sub("[link hidden]", _EMAIL.sub("[email hidden]", text))
        text = _PHONE.sub("[phone hidden]", text)
        return self.names.sub(self.alias, text) if self.names else text


def _same(text: str) -> str:
    return text


def score_text(v: float | None) -> str:
    return "–" if v is None else str(round(v))


def _facts(rec: dict[str, Any]) -> list[str]:
    f = rec["fields"]
    out = [f["current_city"]] if f.get("current_city") else []
    if (days := f.get("notice_period_days")) is not None:
        out.append("Can start now" if days == 0 else f"{days} days notice")
    pay = [f"{float(v):g} LPA {word}" for v, word in ((f.get("current_ctc_lpa"), "now"),
                                                     (f.get("expected_ctc_lpa"), "expected")) if v is not None]
    return out + ([", ".join(pay)] if pay else [])


def _decision(rec: dict[str, Any]) -> tuple[str, str]:
    """What the team last decided, in the words of the page."""
    for h in reversed(rec["history"]):
        if h["actor"] == "manager" and h["to_status"] in ("advanced", "stopped"):
            label = next((s["label"] for s in rec["stages"] if s["node_type"] == h["node_type"]), "")
            return "Advanced" if h["to_status"] == "advanced" else "Stopped", f"After {label.lower()}" if label else ""
    return "Not made yet", "Waiting on the hiring team"


def _figures(rec: dict[str, Any], result: scores.Result | None) -> list[tuple[str, str, str]]:
    done, total = (result.coverage_done, result.coverage_total) if result else (0, 0)
    current = rec["current"] or {}
    pick = {"advance": "Advance", "stop": "Stop"}.get(current.get("recommendation") or "", "None yet")
    rank = f"#{result.rank} of {result.pool_size}" if result and result.rank else "–"
    decision, after = _decision(rec)
    return [
        ("Overall score", f"{score_text(result.absolute if result else None)} / 100",
         f"{done} of {total} scored stages complete"),
        ("Rank", rank, "Among candidates who reached the same stage" if result and result.rank else "Not ranked yet"),
        ("AI recommends", pick, str(current.get("label") or "")),
        ("Team decision", decision, after)]


async def collect(services: Services, application_id: uuid.UUID, workspace_id: uuid.UUID, result: scores.Result | None,
                  company: str, options: dict[str, bool]) -> Report:
    """Everything one candidate's PDF says, with only the parts that were asked for."""
    rec = await services.record(application_id, workspace_id)
    reached = [s["node_type"] for s in rec["stages"] if s["node_type"] != "outcome"]

    async def nothing() -> list[dict[str, Any]]:
        return []

    items, turns = await asyncio.gather(
        services.evidence(application_id, reached) if options["evidence"] else nothing(),
        services.transcript(application_id) if options["transcript"] and "ai_interview" in reached else nothing())
    alias = code_name(application_id)
    hide = Hider(rec["candidate_name"], rec["candidate_email"], alias) if options["hide_names"] else _same
    facts = _facts(rec) if options["hide_names"] else [rec["candidate_email"], *_facts(rec)]
    notes = [{"at": h["at"], "text": hide(h["note"])} for h in rec["history"]
             if h.get("note") and h["actor"] == "manager"] if options["notes"] else []
    labels = {s["node_type"]: s["label"] for s in rec["stages"]}
    evidence = [{"stage": labels[t], "items": [
        {"name": i["name"], "level": i["level"], "note": hide(i.get("note") or ""),
         "quotes": [hide(q) for q in i.get("quotes", [])]} for i in items if i["node_type"] == t]} for t in reached]
    figures = _figures(rec, result)
    return Report(
        name=alias if options["hide_names"] else (rec["candidate_name"] or "Candidate"), listing=rec["listing_title"],
        company=company, facts=[f for f in facts if f], figures=figures if options["notes"] else figures[:3],
        stages=[{"label": s["label"], "at": s["scored_at"] or s["created_at"], "score": score_text(s["score"])}
                for s in rec["stages"] if s["node_type"] != "outcome"],
        evidence=[e for e in evidence if e["items"]], notes=notes,
        transcript=[{"speaker": "Interviewer" if t["speaker"] == "interviewer" else "Candidate",
                     "text": hide(t["text"])} for t in turns])


# ---- files ---------------------------------------------------------------------------------------


def slug(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")[:60] or "report"


def cell(value: Any) -> str:
    """A spreadsheet runs a cell that starts like a formula, and candidates choose their own names."""
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def to_csv(rows: list[dict[str, Any]], results: dict[str, scores.Result], nodes: list[dict[str, Any]],
           hide_names: bool) -> bytes:
    """One row per candidate: where they are, and a score for every scored stage of the pipeline."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Candidate", *([] if hide_names else ["Email"]), "Applied", "Stage", "Status", "Overall score", "Rank",
                *[n["label"] for n in nodes], "AI recommends"])
    for r in rows:
        res = results.get(str(r["application_id"]))
        got = {s["node_type"]: s for s in r["stages"]}
        now = r.get("current") or {}
        who = ([code_name(r["application_id"])] if hide_names
               else [cell(r["candidate_name"]), cell(r["candidate_email"])])
        w.writerow([*who, str(r.get("applied_at") or "")[:10], now.get("label", ""),
                    "withdrawn" if r["status"] == "withdrawn" else str(now.get("status", "")).replace("_", " "),
                    "" if res is None or res.absolute is None else round(res.absolute),
                    res.rank if res and res.rank else "",
                    *["" if (s := got.get(n["node_type"])) is None or s.get("score") is None else round(s["score"])
                      for n in nodes], now.get("recommendation") or ""])
    return ("\ufeff" + out.getvalue()).encode()  # the mark tells Excel the file is UTF-8


async def build(services: Services, export: dict[str, Any]) -> tuple[str, str, bytes]:
    """The file for an export: its name, its type and its bytes."""
    listing_id, workspace_id, options = export["job_id"], export["workspace_id"], export["options"]
    rows = await services.snapshot(listing_id, workspace_id)
    listing = await services.listing(listing_id, reports.applied_version(rows))
    results = {r.application_id: r for r in scores.compute(listing["definition"], reports.candidates_of(rows))}
    chosen = {str(a) for a in export["application_ids"]}
    rows = [r for r in rows if str(r["application_id"]) in chosen]
    title = slug(listing["title"])
    if export["format"] == "csv":
        return f"{title}-candidates.csv", "text/csv; charset=utf-8", to_csv(
            rows, results, scores.scored_nodes(listing["definition"]), options["hide_names"])

    limit = asyncio.Semaphore(_AT_ONCE)

    async def one(row: dict[str, Any]) -> tuple[str, bytes]:
        async with limit:
            app_id = uuid.UUID(str(row["application_id"]))
            report = await collect(services, app_id, workspace_id, results.get(str(app_id)),
                                   listing.get("company") or "", options)
            return slug(report.name), await asyncio.to_thread(report_pdf.render, report, datetime.now(UTC))

    pages = await asyncio.gather(*(one(r) for r in rows))
    if len(pages) == 1:
        return f"{pages[0][0]}-{title}.pdf", "application/pdf", pages[0][1]
    out, used = io.BytesIO(), set[str]()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in pages:
            n, unique = 2, name
            while unique in used:
                unique, n = f"{name}-{n}", n + 1
            used.add(unique)
            z.writestr(f"{unique}.pdf", data)
    return f"{title}-reports.zip", "application/zip", out.getvalue()


async def prepare(db: Database, bus: EventBus, services: Services, export_id: uuid.UUID) -> None:
    """The background half of an export of several reports. A second delivery finds it done."""
    async with db.transaction() as tx:
        export = await repo.get(tx, export_id)
    if export is None or export["status"] != "preparing":
        return
    filename, content_type, data = await build(services, export)
    async with db.transaction() as tx:
        export = await repo.get(tx, export_id, for_update=True)
        if export is None or export["status"] != "preparing":
            return
        await repo.finish(tx, export_id, filename=filename, content_type=content_type, data=data)
        await bus.publish(tx, bus.event("export.ready", subject=export_id, workspace_id=export["workspace_id"], data={
            "export_id": export_id, "listing_id": export["job_id"], "user_id": export["requested_by"],
            "candidates": len(export["application_ids"])}))


