"""One candidate's take-home: prepared at the invite, handed in before the deadline, reviewed against the
rubric.

| Status        | Means                                                                              |
| invited       | Waiting for the candidate; open until `deadline_at`                                |
| submitted     | Accepted and pinned; the review runs (or waits for the AI budget)                  |
| reviewed      | Scored with evidence                                                               |
| needs_review  | The hiring team scores it by hand (the repository vanished, nothing readable, the model failed) |
| missed        | The deadline passed without a hand-in; the manager can give one extension          |
| closed        | The candidate withdrew                                                             |

Every hand-in is checked when it arrives, and a refused one is recorded with its reason so the candidate can
fix it and try again until the deadline: a link that isn't a repository, a private or missing repository, an
empty one, one over the size limit, or a document that is the wrong type, too large, password-protected or a
scan. A GitHub hand-in pins the default branch's commit at that moment, so later pushes change nothing. Past the
deadline nothing is accepted ("late"); the take-home becomes missed until the manager extends it.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import PurePath
from typing import Any

from hirevine_ai import documents
from hirevine_ai.budget import BudgetGate
from hirevine_ai.usage import metering
from hirevine_core.db import Database, Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus
from hirevine_storage import ObjectNotFound, Storage

from app.config import Settings
from app.domain import github as gh
from app.domain import sources
from app.domain.clients import Services
from app.graphs import takehome_review
from app.repo import takehome as repo

log = logging.getLogger("hirevine.assessment.takehome")

NODE = "take_home"
#: A hand-in that started before the deadline but arrives a moment after still counts.
LATE_GRACE_SECONDS = 60
DOCUMENT_SUFFIXES = {".pdf": "application/pdf",
                     ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                     ".md": "text/markdown", ".markdown": "text/markdown"}


def now() -> datetime:
    return datetime.now(UTC)


def takehome_node(listing: dict[str, Any]) -> dict[str, Any] | None:
    return next((n for n in listing["definition"]["nodes"] if n["type"] == NODE), None)


def _event_data(t: dict[str, Any]) -> dict[str, Any]:
    return {"stage_run_id": t["stage_run_id"], "application_id": t["application_id"], "listing_id": t["job_id"],
            "node_type": NODE}


# ---- the brief and the invite -----------------------------------------------------------------------


async def ensure_brief(tx: Tx, services: Services, *, listing_id: uuid.UUID, version: int,
                       workspace_id: uuid.UUID) -> dict[str, Any] | None:
    """The version's brief, copied from its pipeline the first time. None when the version has no take-home."""
    current = await repo.brief(tx, listing_id, version)
    if current is not None:
        return current
    listing = await services.listing(listing_id, version)
    node = takehome_node(listing)
    if node is None:
        return None
    return await repo.save_brief(tx, {
        "job_id": listing_id, "pipeline_version": version, "workspace_id": workspace_id,
        "brief": node.get("brief") or "", "rubric": node.get("rubric") or [],
        "submission_types": list(node.get("submission_types") or ["github", "document"]),
        "deadline_days": int(node.get("deadline_days") or 5), "effort_hours": node.get("effort_hours")})


async def prepare(tx: Tx, services: Services, data: dict[str, Any], workspace_id: uuid.UUID) -> dict[str, Any] | None:
    """stage.invited for a take-home: copy the brief and open the take-home until the invite's deadline."""
    listing_id = uuid.UUID(str(data["listing_id"]))
    version = data.get("pipeline_version")
    if version is None:
        version = int((await services.listing(listing_id))["version"])
    brief = await ensure_brief(tx, services, listing_id=listing_id, version=int(version), workspace_id=workspace_id)
    if brief is None:
        log.warning("invited to a take-home, but version %s of %s has none", version, listing_id)
        return None
    deadline = data.get("deadline")
    return await repo.add(tx, {
        "stage_run_id": data["stage_run_id"], "application_id": data["application_id"], "workspace_id": workspace_id,
        "job_id": listing_id, "candidate_id": data["candidate_id"], "pipeline_version": int(version),
        "deadline_at": datetime.fromisoformat(str(deadline)) if deadline else
        now() + timedelta(days=int(brief["deadline_days"]))})


def past_deadline(t: dict[str, Any], at: datetime | None = None) -> bool:
    return t["deadline_at"] is not None and (at or now()) > t["deadline_at"] + timedelta(seconds=LATE_GRACE_SECONDS)


def is_settled(t: dict[str, Any]) -> bool:
    """Whether `settle` would leave the take-home as it is, so showing it needs no lock."""
    return not (t["status"] == "invited" and past_deadline(t))


async def settle(tx: Tx, t: dict[str, Any]) -> dict[str, Any]:
    """An open take-home whose deadline passed is missed (the application service's cron marks the stage)."""
    if not is_settled(t):
        return await repo.update(tx, t["id"], {"status": "missed"})
    return t


async def extend(tx: Tx, data: dict[str, Any]) -> None:
    """stage.extended: the manager gave the candidate more time. A missed take-home opens again."""
    t = await repo.for_stage_run(tx, uuid.UUID(str(data["stage_run_id"])), for_update=True)
    if t is None or t["status"] not in ("invited", "missed"):
        return
    await repo.update(tx, t["id"], {"status": "invited", "deadline_at": datetime.fromisoformat(str(data["deadline"])),
                                    "extensions": min(t["extensions"] + 1, 1), "extended_at": now()})


async def close(tx: Tx, application_id: uuid.UUID) -> None:
    t = await repo.for_application(tx, application_id, for_update=True)
    if t is not None and t["status"] == "invited":
        await repo.update(tx, t["id"], {"status": "closed"})


# ---- handing in -----------------------------------------------------------------------------------


def check_open(t: dict[str, Any], kind: str, allowed: list[str]) -> None:
    """Refuse a hand-in that can't be taken at all (nothing is recorded for these)."""
    if t["status"] == "missed" or (t["status"] == "invited" and past_deadline(t)):
        raise Problem(409, "late", "The deadline has passed, so this cannot be submitted. The hiring team can give "
                                   "you more time; you will be notified here if they do.")
    if t["status"] in ("submitted", "reviewed", "needs_review"):
        raise Problem(409, "already_submitted", "You have already submitted this take-home.")
    if t["status"] != "invited":
        raise Problem(409, "closed", "This take-home is closed.")
    if kind not in allowed:
        what = "a GitHub repository" if allowed == ["github"] else "a document"
        raise Problem(422, "type_not_allowed", f"This take-home takes {what} only.")


async def _reject(tx: Tx, t: dict[str, Any], kind: str, code: str, message: str, **what: Any) -> dict[str, Any]:
    return await repo.add_rejection(tx, t["id"], {"at": now(), "kind": kind, "code": code, "message": message,
                                                  **what})


async def _accept(tx: Tx, bus: EventBus, t: dict[str, Any], fields: dict[str, Any]) -> dict[str, Any]:
    t = await repo.update(tx, t["id"], {"status": "submitted", "submitted_at": now(), **fields})
    await bus.publish(tx, bus.event("stage.submitted", subject=t["stage_run_id"], workspace_id=t["workspace_id"],
                                    data=_event_data(t) | {"by": "candidate"}))
    return t


async def submit_github(tx: Tx, bus: EventBus, github: gh.GitHub, t: dict[str, Any], url: str, settings: Settings
                        ) -> tuple[dict[str, Any], Problem | None]:
    """Check a repository link and pin its commit. Returns the take-home and, for a refused link, the problem
    to answer with after the caller commits the recorded rejection. GitHub being unreachable raises 503 and
    records nothing."""
    url = url.strip()
    try:
        owner, name = gh.parse_url(url)
        try:
            info = await github.repo(owner, name)
            if info is None:
                raise gh.Rejected("not_found_or_private", (
                    "We could not open that repository. Check the link, and make sure the repository is public: "
                    "private repositories cannot be reviewed."))
            if info.private:
                raise gh.Rejected("private", "That repository is private. Make it public, or submit a document "
                                             "instead.")
            limit_kb = settings.takehome_max_repo_mb * 1024
            if info.size_kb > limit_kb:
                raise gh.Rejected("too_large", (
                    f"That repository is {info.size_kb / 1024:.0f} MB, over the {settings.takehome_max_repo_mb} MB "
                    "limit. Remove build output, datasets or videos from it, or submit a document instead."))
            sha = await github.head(owner, name, info.default_branch)
            if sha is None:
                raise gh.Rejected("empty", "That repository has no commits yet. Push your work, then submit it.")
        except gh.Unavailable as exc:
            log.warning("GitHub unavailable while checking %s/%s: %s", owner, name, exc)
            raise Problem(503, "github_unavailable", "We could not reach GitHub at this time. Nothing was submitted; "
                                                     "try again in a few minutes.") from None
    except gh.Rejected as r:
        t = await _reject(tx, t, "github", r.code, r.message, url=url[:300])
        return t, Problem(422, r.code, r.message)
    t = await _accept(tx, bus, t, {"kind": "github", "url": info.html_url, "repo_full_name": info.full_name,
                                   "commit_sha": sha, "size_bytes": info.size_kb * 1024})
    return t, None


def upload_key(t: dict[str, Any], filename: str) -> tuple[str, str]:
    """(storage key, content type) for a document upload, or 422 for a type we don't take."""
    suffix = PurePath(filename).suffix.lower()
    if suffix not in DOCUMENT_SUFFIXES:
        raise Problem(422, "unsupported_file", "Upload a PDF, Word (.docx) or Markdown (.md) file.")
    return f"takehomes/{t['candidate_id']}/{t['id']}/{uuid.uuid4()}{suffix}", DOCUMENT_SUFFIXES[suffix]


async def submit_document(tx: Tx, bus: EventBus, storage: Storage, t: dict[str, Any], key: str, filename: str,
                          settings: Settings) -> tuple[dict[str, Any], Problem | None]:
    """Read the uploaded document and accept it, or record why it was refused."""
    if not key.startswith(f"takehomes/{t['candidate_id']}/{t['id']}/"):
        raise Problem(422, "bad_upload", "That upload is not for this take-home. Upload the file again.")
    try:
        data = await storage.get(key)
    except ObjectNotFound:
        raise Problem(409, "not_uploaded", "The file has not arrived yet. Try the upload again.") from None
    try:
        sources.from_document(filename, data, settings.takehome_max_document_bytes)
    except documents.UnsupportedFile as exc:
        await storage.delete(key)
        t = await _reject(tx, t, "document", "unreadable_file", str(exc), filename=filename[:200])
        return t, Problem(422, "unreadable_file", str(exc))
    t = await _accept(tx, bus, t, {"kind": "document", "storage_key": key, "filename": filename[:200],
                                   "size_bytes": len(data)})
    return t, None


# ---- review ---------------------------------------------------------------------------------------


class NothingToReview(Exception):
    pass


async def load_source(t: dict[str, Any], github: gh.GitHub, storage: Storage, settings: Settings) -> sources.Source:
    if t["kind"] == "github":
        owner, name = t["repo_full_name"].split("/", 1)
        data = await github.tarball(owner, name, t["commit_sha"], settings.takehome_max_repo_mb * 1024 * 1024)
        src = sources.from_repository(gh.untar(data, sources.MAX_FILE_BYTES))
    else:
        data = await storage.get(t["storage_key"])
        src = sources.from_document(t["filename"] or "document", data, settings.takehome_max_document_bytes)
    if not src.files:
        raise NothingToReview()
    return src


async def review(tx: Tx, bus: EventBus, gate: BudgetGate | None, github: gh.GitHub, storage: Storage,
                 settings: Settings, takehome_id: uuid.UUID) -> None:
    """Review a handed-in take-home and publish stage.scored. When the day's AI budget is spent it waits for the
    review-waiting cron. GitHub being down raises, so the event bus retries (and the cron after that)."""
    t = await repo.get(tx, takehome_id, for_update=True)
    if t is None or t["status"] != "submitted":
        return
    if gate is not None and not (status := await gate.check(t["workspace_id"])).allowed:
        log.info("review of %s waits for the %s budget", takehome_id, status.scope)
        await repo.update(tx, t["id"], {"reason": "waiting_budget"})
        return
    try:
        src = await load_source(t, github, storage, settings)
    except gh.Unavailable:
        raise
    except (gh.Rejected, ObjectNotFound) as exc:
        log.warning("take-home %s cannot be fetched: %s", takehome_id, exc)
        await _needs_review(tx, bus, t, "submission_unavailable")
        return
    except (NothingToReview, documents.UnsupportedFile):
        await _needs_review(tx, bus, t, "nothing_to_review")
        return
    brief = await repo.brief(tx, t["job_id"], t["pipeline_version"])
    with metering() as meter:
        try:
            out = await takehome_review.review(brief=(brief or {}).get("brief") or "",
                                               rubric=(brief or {}).get("rubric"), files=src.files,
                                               kind=t["kind"], hidden_text=src.hidden_text)
        except Exception:
            out = None
            log.exception("take-home review failed for %s", takehome_id)
    if meter.calls:
        await bus.publish(tx, bus.event("ai.usage.recorded", subject=t["application_id"],
                                        workspace_id=t["workspace_id"],
                                        data={"service": "assessment", "items": meter.items()}))
    if out is None or "not_graded" in out["flags"]:
        await _needs_review(tx, bus, t, "model_failed")
        return
    flags = list(out["flags"]) + (["partial_review"] if src.partial else [])
    t = await repo.update(tx, t["id"], {
        "status": "reviewed", "score": out["score"], "flags": sorted(flags), "reason": None,
        "review": {"items": out["items"], "files_read": len(src.files), "chars_read": src.chars,
                   "skipped": src.skipped, "partial": src.partial, "files": [f["path"] for f in src.files][:300],
                   "injection_flags": out.get("injection_flags", [])[:20], "model_calls": out.get("model_calls", 0)},
        "model_id": takehome_review.model_label(), "prompt_version": takehome_review.prompt_label(),
        "reviewed_at": now()})
    await _scored(tx, bus, t, status="scored", score=float(out["score"]))


async def _needs_review(tx: Tx, bus: EventBus, t: dict[str, Any], reason: str) -> None:
    t = await repo.update(tx, t["id"], {"status": "needs_review", "reason": reason})
    await _scored(tx, bus, t, status="needs_review", reason=reason)


async def _scored(tx: Tx, bus: EventBus, t: dict[str, Any], *, status: str, score: float | None = None,
                  reason: str | None = None) -> None:
    await bus.publish(tx, bus.event("stage.scored", subject=t["application_id"], workspace_id=t["workspace_id"],
                                    data=_event_data(t) | {"status": status, "score": score, "reason": reason}))


async def review_waiting(db: Database, bus: EventBus, gate: BudgetGate | None, github: gh.GitHub, storage: Storage,
                         settings: Settings) -> dict[str, int]:
    """Cron: review take-homes handed in more than five minutes ago and still waiting (the AI budget was spent,
    GitHub was down, or a run never finished), each in its own transaction."""
    done = waiting = 0
    async with db.transaction() as tx:
        rows = await repo.unreviewed(tx, older_than_seconds=300)
    for row in rows:
        try:
            async with db.transaction() as tx:
                await review(tx, bus, gate, github, storage, settings, row["id"])
                after = await repo.get(tx, row["id"])
                if after and after["status"] == "submitted":
                    waiting += 1
                else:
                    done += 1
        except Exception:
            log.exception("could not review the waiting take-home %s", row["id"])
            waiting += 1
    return {"reviewed": done, "waiting": waiting}


async def erase(tx: Tx, storage: Storage, candidate_id: uuid.UUID) -> None:
    for key in await repo.erase_for(tx, candidate_id):
        try:
            await storage.delete(key)
        except Exception:
            log.exception("could not delete the take-home document %s", key)
