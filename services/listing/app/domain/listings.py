"""Listing rules: what blocks publishing, the policy flags a listing has open, and saving a pipeline
version (from the form, an approved chat patch or the first draft)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import TypeAdapter

from hirevine_core.db import Tx
from hirevine_core.errors import Problem
from hirevine_events import EventBus
from hirevine_pipeline import PatchError, PipelineDefinition, PolicyFlag, apply_patch, diff
from hirevine_pipeline.definition import NODE_LABELS, text_fields
from hirevine_pipeline.patches import DiffEntry, Operation, summarize
from hirevine_pipeline.policy import CATEGORY_LABELS, Fix, fix, merge, quote_in, scan

from app.api import schemas
from app.repo import listings

_flags = TypeAdapter(list[PolicyFlag])
_ops = TypeAdapter(list[Operation])

MIN_DESCRIPTION = 50


def texts(job: dict[str, Any], definition: PipelineDefinition) -> dict[str, str]:
    """Every piece of free text the policy check reads, by location."""
    return {"title": job["title"], "description": job["description"], **dict(text_fields(definition))}


def policy_flags(job: dict[str, Any], definition: PipelineDefinition) -> list[PolicyFlag]:
    """Model flags whose quote is still in the text, plus the rules run on the text as it is now."""
    current = texts(job, definition)
    model = [f for f in _flags.validate_python(job["policy_flags"] or [])
             if quote_in(current.get(f.field, ""), f.quote)]
    rules = [f for loc, text in current.items() for f in scan(loc, text)]
    return merge(model, rules)


def suggested_fix(job: dict[str, Any], flag: PolicyFlag) -> tuple[Fix, str] | None:
    """The edit that clears a flag in the listing's own text. Pipeline text is edited on the canvas, and a title
    can't lose all its words."""
    if flag.field not in ("title", "description"):
        return None
    found = fix(job[flag.field], flag)
    return None if found and flag.field == "title" and not found[1].strip() else found


def policy_state(job: dict[str, Any], definition: PipelineDefinition) -> schemas.PolicyState:
    confirmations = job["policy_confirmations"] or []
    confirmed = {c["key"] for c in confirmations}

    def edit(f: PolicyFlag) -> Fix | None:
        found = suggested_fix(job, f)
        return found[0] if found else None

    open_ = [schemas.FlagOut(key=f.key, field=f.field, quote=f.quote, category=f.category,
                             category_label=CATEGORY_LABELS.get(f.category, f.category), reason=f.reason,
                             suggestion=f.suggestion, source=f.source, fix=edit(f))
             for f in policy_flags(job, definition) if f.key not in confirmed]
    return schemas.PolicyState(open=open_, confirmed=[schemas.Confirmation(**c) for c in confirmations])


def blockers(job: dict[str, Any], policy: schemas.PolicyState) -> list[schemas.Blocker]:
    out: list[schemas.Blocker] = []
    if job["status"] != "draft":
        out.append(schemas.Blocker(code="not_draft", message="This listing is already published."))
    if not job["title"].strip():
        out.append(schemas.Blocker(code="title_missing", message="Add a job title."))
    if len(job["description"].strip()) < MIN_DESCRIPTION:
        out.append(schemas.Blocker(code="description_missing", message="Add the job description."))
    if policy.open:
        n = len(policy.open)
        out.append(schemas.Blocker(
            code="policy_flags_open",
            message=f"{n} {'line needs' if n == 1 else 'lines need'} a look: edit {'it' if n == 1 else 'them'} "
                    "or confirm a genuine requirement."))
    return out


def to_version(row: dict[str, Any]) -> schemas.PipelineVersion:
    return schemas.PipelineVersion(version=row["version"], parent_version=row["parent_version"], source=row["source"],
                                   definition=PipelineDefinition.model_validate(row["definition"]),
                                   changes=row["changes"] or [], created_by=row["created_by"],
                                   created_at=row["created_at"])


async def load(tx: Tx, job_id: uuid.UUID, *, for_update: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
    job = await listings.get(tx, job_id, for_update=for_update)
    if job is None:
        raise Problem(404, "not_found", "No such listing")
    ver = await listings.version(tx, job_id, job["current_version"])
    assert ver is not None
    return job, ver


def view(job: dict[str, Any], ver: dict[str, Any]) -> schemas.Listing:
    pipeline = to_version(ver)
    policy = policy_state(job, pipeline.definition)
    blocks = blockers(job, policy)
    return schemas.Listing(
        id=job["id"], workspace_id=job["workspace_id"], title=job["title"], company=job["company"],
        summary=job["summary"],
        description=job["description"], location=job["location"], seniority=job["seniority"], status=job["status"],
        current_version=job["current_version"], published_version=job["published_version"],
        published_at=job["published_at"], created_at=job["created_at"], updated_at=job["updated_at"],
        builder_thread_id=job["builder_thread_id"], pipeline=pipeline, policy=policy, blockers=blocks,
        can_publish=not blocks, hidden=job.get("hidden_at") is not None, hidden_reason=job.get("hidden_reason"),
        locked=locked(job), closed_at=job.get("closed_at"), close_mode=job.get("close_mode"),
        close_cutoff_at=job.get("close_cutoff_at"))


def summary(job: dict[str, Any]) -> schemas.ListingSummary:
    fields = {k: job[k] for k in schemas.ListingSummary.model_fields if k != "hidden"}
    return schemas.ListingSummary(**fields, hidden=job.get("hidden_at") is not None)


def admin_view(job: dict[str, Any]) -> schemas.AdminListing:
    fields = {k: job[k] for k in schemas.AdminListing.model_fields if k != "hidden"}
    return schemas.AdminListing(**fields, hidden=job["hidden_at"] is not None)


async def save_version(tx: Tx, bus: EventBus, job: dict[str, Any], base: dict[str, Any],
                       new: PipelineDefinition, *, source: str, actor_id: uuid.UUID, changes: list[str],
                       patch_id: uuid.UUID | None = None) -> int:
    """Store `new` as the next version. A published listing serves it to new applicants at once;
    candidates already in the pipeline keep the version they applied under."""
    version = job["current_version"] + 1
    await listings.add_version(tx, job_id=job["id"], workspace_id=job["workspace_id"], version=version,
                               parent=base["version"], schema_version=new.schema_version,
                               definition=new.model_dump(mode="json"), source=source, patch_id=patch_id,
                               changes=changes, created_by=actor_id)
    fields: dict[str, Any] = {"current_version": version}
    if job["status"] == "published":
        fields["published_version"] = version
    await listings.update_fields(tx, job["id"], fields)
    await bus.publish(tx, bus.event("pipeline.versioned", subject=job["id"], workspace_id=job["workspace_id"],
                                    data={"listing_id": job["id"], "version": version,
                                          "parent_version": base["version"], "source": source}))
    return version


def locked(job: dict[str, Any]) -> bool:
    """True once a candidate has applied: the listing and its pipeline no longer change."""
    return job.get("first_applied_at") is not None


def ensure_editable(job: dict[str, Any]) -> None:
    if job["status"] == "closed":
        raise Problem(409, "listing_closed", "This listing is closed")
    if job["status"] != "draft" and not locked(job):
        raise Problem(409, "listing_published", "This listing is published, so it cannot change",
                      detail="Candidates apply to the pipeline as it was published. To hire with a different "
                             "pipeline, start a new listing.")
    if locked(job):
        raise Problem(409, "listing_locked", "Candidates have applied, so this listing cannot change",
                      detail="Every candidate goes through the pipeline they applied to. To hire with a different "
                             "pipeline, start a new listing.")


async def save_form(tx: Tx, bus: EventBus, job_id: uuid.UUID, base_version: int, definition: PipelineDefinition,
                    actor_id: uuid.UUID) -> tuple[bool, list[str], list[DiffEntry]]:
    job, ver = await load(tx, job_id, for_update=True)
    ensure_editable(job)
    if base_version != job["current_version"]:
        raise Problem(409, "version_conflict", "The pipeline changed since you opened it",
                      detail="Reload to see the latest version, then make your change again.",
                      current_version=job["current_version"])
    current = PipelineDefinition.model_validate(ver["definition"])
    entries = diff(current, definition)
    if not entries:
        return False, [], []
    changes = summarize(entries)
    await save_version(tx, bus, job, ver, definition, source="form", actor_id=actor_id, changes=changes)
    return True, changes, entries


async def apply_chat_patch(tx: Tx, bus: EventBus, job_id: uuid.UUID, *, patch_id: uuid.UUID, base_version: int,
                           operations: list[Any], changes: list[str], actor_id: uuid.UUID) -> schemas.PatchResult:
    """Apply an approved chat patch once. A second delivery (the builder's call and the event) returns
    the version the first one made."""
    # Lock first: when both arrive together, the second must see the version the first one made, not a conflict.
    job, ver = await load(tx, job_id, for_update=True)
    done = await listings.version_for_patch(tx, patch_id)
    if done is not None:
        return schemas.PatchResult(listing_id=done["job_id"], version=done["version"], applied=False,
                                   changes=changes, diff=[])
    ensure_editable(job)
    if base_version != job["current_version"]:
        raise Problem(409, "version_conflict", "The pipeline changed since this change was proposed",
                      current_version=job["current_version"])
    base = PipelineDefinition.model_validate(ver["definition"])
    try:
        result = apply_patch(base, _ops.validate_python([o if isinstance(o, dict) else o.model_dump(mode="json")
                                                         for o in operations]))
    except PatchError as exc:
        raise Problem(422, "patch_invalid", "This change cannot be applied", detail=str(exc),
                      operation=exc.index) from exc
    version = await save_version(tx, bus, job, ver, result.definition, source="chat", actor_id=actor_id,
                                 changes=changes or summarize(result.diff), patch_id=patch_id)
    return schemas.PatchResult(listing_id=job_id, version=version, applied=True,
                               changes=changes or summarize(result.diff), diff=result.diff)


async def undo_version(tx: Tx, bus: EventBus, job_id: uuid.UUID, version: int,
                       actor_id: uuid.UUID) -> schemas.PatchResult:
    """Undo the latest version by saving the one before it again. History keeps both. Refused once anything was
    changed after it, since that would undo the later change too."""
    job, ver = await load(tx, job_id, for_update=True)
    ensure_editable(job)
    if version != job["current_version"]:
        raise Problem(409, "version_conflict", "The pipeline has changed since",
                      detail="Undo only works on the latest change. Ask for the change you want instead.",
                      current_version=job["current_version"])
    before = await listings.version(tx, job_id, ver["parent_version"]) if ver["parent_version"] else None
    if before is None:
        raise Problem(409, "nothing_to_undo", "This is the first version, so there is nothing to go back to")
    target = PipelineDefinition.model_validate(before["definition"])
    entries = diff(PipelineDefinition.model_validate(ver["definition"]), target)
    changes = [f"Undo version {version}"]
    new = await save_version(tx, bus, job, ver, target, source="chat", actor_id=actor_id, changes=changes)
    return schemas.PatchResult(listing_id=job_id, version=new, applied=True, changes=changes, diff=entries)


def confirmation(flag: schemas.FlagOut, reason: str, actor_id: uuid.UUID) -> dict[str, Any]:
    return {"key": flag.key, "field": flag.field, "quote": flag.quote, "category": flag.category,
            "reason": reason, "confirmed_by": str(actor_id), "confirmed_at": datetime.now(UTC).isoformat()}


# ---- public board ------------------------------------------------------------------------------


def public_steps(definition: dict[str, Any]) -> list[schemas.PublicStep]:
    """The pipeline in a candidate's words: what each step asks of them. No thresholds or weights."""
    defn = PipelineDefinition.model_validate(definition)
    steps: list[schemas.PublicStep] = []
    for n in defn.nodes:
        match n.type:
            case "resume_analysis":
                detail = "Your resume is read against the role's requirements. Each finding quotes your resume."
            case "take_home":
                effort = f"About {n.effort_hours} {'hour' if n.effort_hours == 1 else 'hours'} of work" \
                    if n.effort_hours else "A short assignment"
                detail = f"{effort}, due {n.deadline_days} days after you are invited."
            case "online_assessment":
                detail = (f"A {n.time_limit_minutes}-minute test of {n.question_count} questions, started within "
                          f"{n.window_days} days of the invite.")
            case "ai_interview":
                detail = f"A {n.duration_minutes}-minute voice interview with an AI interviewer."
            case _:
                detail = "All applicants receive a decision and feedback when the role closes."
        steps.append(schemas.PublicStep(type=n.type, label=NODE_LABELS[n.type], detail=detail))
    return steps


def public_summary(job: dict[str, Any]) -> schemas.PublicListingSummary:
    return schemas.PublicListingSummary(**{k: job[k] for k in schemas.PublicListingSummary.model_fields})
