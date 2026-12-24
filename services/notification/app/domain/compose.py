"""What each event says, to whom. Events carry IDs only, so the listing title comes from the listing
service. Links are paths inside the app the audience uses (manager app for workspaces, candidate app for
candidates). Dates are shown in IST."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

IST = timezone(timedelta(hours=5, minutes=30), "IST")

INVITES = {
    "take_home": "the take-home assignment",
    "online_assessment": "the online assessment",
    "ai_interview": "the AI interview",
}


SCORED = {
    "resume_analysis": "Resume analysed",
    "online_assessment": "Online assessment graded",
    "take_home": "Take-home reviewed",
    "ai_interview": "AI interview scored",
}

NEEDS_REVIEW_INTERVIEW = {
    "no_answers": "The candidate didn't answer any questions.",
}

NEEDS_REVIEW_TAKEHOME = {
    "submission_unavailable": "The repository or document couldn't be fetched for review.",
    "nothing_to_review": "We found nothing readable to review in it.",
}


SCORED_MANY = {
    "resume_analysis": "{n} resumes analysed",
    "online_assessment": "{n} online assessments graded",
    "take_home": "{n} take-homes reviewed",
    "ai_interview": "{n} AI interviews scored",
}


@dataclass(frozen=True)
class Rollup:
    """How a routine workspace notification rolls up while unread: the group it counts into, and its
    title, body and link once it counts more than one event (`{n}` is the count)."""

    group: str
    title: str
    body: str
    link: str


@dataclass(frozen=True)
class Note:
    audience: str  # user | workspace
    user_id: uuid.UUID | None
    workspace_id: uuid.UUID | None
    kind: str
    title: str
    body: str
    link: str
    rollup: Rollup | None = None


def _ist(value: Any) -> str:
    when = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    return when.astimezone(IST).strftime("%-d %b, %-I:%M %p IST")


def compose(event_type: str, data: dict[str, Any], workspace_id: uuid.UUID | None, title: str) -> list[Note]:
    role = title or "a role"
    listing, application = data.get("listing_id"), data.get("application_id")
    board = f"/listings/{listing}/candidates"
    page = f"{board}/{application}"
    mine = f"/applications/{application}"
    candidate = uuid.UUID(str(data["candidate_id"])) if data.get("candidate_id") else None

    def ws(kind: str, t: str, body: str) -> Note:
        """Needs the manager: one notification each, opening the candidate."""
        return Note("workspace", None, workspace_id, kind, t, body, page)

    def routine(kind: str, t: str, body: str, many: str, many_body: str, group: str = "") -> Note:
        """Routine news: rolls up per listing while unread, and then opens the board."""
        key = f"{kind}:{listing}{':' + group if group else ''}"
        return Note("workspace", None, workspace_id, kind, t, body, page,
                    Rollup(key, f"{many} for {role}", many_body, board))

    def user(kind: str, t: str, body: str) -> Note:
        return Note("user", candidate, None, kind, t, body, mine)

    def plan(kind: str, t: str, body: str, link: str = "/plan") -> Note:
        return Note("workspace", None, workspace_id, kind, t, body, link)

    match event_type:
        case "listing.closed" if data.get("mode") == "wait":
            until = f" until {_ist(data['cutoff_at'])}" if data.get("cutoff_at") else ""
            return [plan("listing_closed", f"{role} is closed",
                         f"It no longer takes applications. Candidates in a stage can finish it{until}; outcomes "
                         "are drafted once everyone's done.", f"/listings/{listing}/outcome")]
        case "listing.closed":
            return [plan("listing_closed", f"{role} is closed",
                         "It no longer takes applications, and candidates who hadn't started their stage were "
                         "stopped. Outcomes are drafted once the rest are scored.", f"/listings/{listing}/outcome")]
        case "outcome.ready":
            n = int(data.get("candidates") or 0)
            return [plan("outcome_ready", f"Outcomes for {role} are ready to review",
                         f"Feedback for {n} candidate{'' if n == 1 else 's'} is drafted. Review it, then release "
                         "it to everyone at once.", f"/listings/{listing}/outcome")]
        case "outcome.released":
            return [Note("user", uuid.UUID(str(r["candidate_id"])), None, "outcome_released",
                         f"Your decision for {role} is ready", "Open your application to read it and your feedback.",
                         f"/applications/{r['application_id']}")
                    for r in data.get("recipients", [])]
        case "listing.cap_reached":
            return [plan("listing_cap_reached", f"{role} reached its applicant limit",
                         f"It has {data['applicants']} applicants and no longer takes applications. "
                         "Contact us to raise the limit.")]
        case "listing.moderated" if data.get("action") == "hide":
            return [plan("listing_hidden", f"Hirevine hid {role} from the job board",
                         "It no longer takes applications. Open the listing to see why.", f"/listings/{listing}")]
        case "listing.moderated":
            return [plan("listing_restored", f"{role} is back on the job board",
                         "It takes applications again.", f"/listings/{listing}")]
        case "quota.granted" if data.get("source") != "free_plan":
            n = int(data["listings"])
            return [plan("quota_granted", f"You can publish {n} more listing{'' if n == 1 else 's'}",
                         "Your plan's listing limit was raised.")]
        case "budget.exceeded" if data.get("scope") == "workspace":
            return [plan("ai_budget_reached", "AI work is paused until tomorrow",
                         "Your workspace used today's AI budget. New resumes are analysed after midnight IST; "
                         "candidates see \"Under review\" until then.")]
        case "support.replied":
            # The same path in the manager and the candidate app.
            return [Note("user", uuid.UUID(str(data["user_id"])), None, "support_replied",
                         "Hirevine support replied", "Open your request to read the answer.",
                         f"/support/{data['request_id']}")]
        case "application.submitted":
            return [routine("application_new", f"New application for {role}", "Resume analysis has started.",
                            "{n} new applications", "Resume analysis has started for each of them."),
                    user("application_received", f"Application received: {role}",
                         "Your resume is being reviewed. We'll tell you about the next step here.")]
        case "application.withdrawn":
            return [routine("application_withdrawn", f"A candidate withdrew from {role}",
                            "They are no longer in the ranking.", "{n} candidates withdrew",
                            "They are no longer in the ranking.")]
        case "stage.scored" if data.get("status") == "needs_review" and data.get("node_type") == "take_home":
            why = NEEDS_REVIEW_TAKEHOME.get(str(data.get("reason")), "It couldn't be reviewed automatically.")
            return [ws("stage_needs_review", f"A take-home for {role} needs you",
                       f"{why} Review it by hand or stop the candidate on the board.")]
        case "stage.submitted" if data.get("node_type") == "take_home":
            return [routine("takehome_submitted", f"A candidate handed in the take-home for {role}",
                            "The review has started; you'll be told when it's ready.",
                            "{n} candidates handed in the take-home", "Their reviews have started.")]
        case "stage.submitted" if data.get("node_type") == "ai_interview":
            return [routine("interview_submitted", f"A candidate finished the AI interview for {role}",
                            "Scoring has started; you'll be told when the transcript and score are ready.",
                            "{n} candidates finished the AI interview", "Their scoring has started.")]
        case "stage.scored" if data.get("status") == "needs_review" and data.get("node_type") == "ai_interview":
            why = NEEDS_REVIEW_INTERVIEW.get(str(data.get("reason")), "It couldn't be scored automatically.")
            return [ws("stage_needs_review", f"An AI interview for {role} needs you",
                       f"{why} Read the transcript and score it by hand, or stop the candidate on the board.")]
        case "stage.extended":
            return [user("stage_extended", f"More time for the take-home for {role}",
                         f"The hiring team extended your deadline to {_ist(data['deadline'])}.")]
        case "stage.scored" if data.get("status") == "needs_review" and data.get("node_type") == "online_assessment":
            why = ("We couldn't write enough good questions for it." if data.get("reason") == "no_questions"
                   else "It couldn't be graded automatically.")
            return [ws("stage_needs_review", f"An online assessment for {role} needs you",
                       f"{why} Score it by hand or stop the candidate on the board.")]
        case "stage.scored" if data.get("status") == "needs_review":
            return [ws("stage_needs_review", f"A resume for {role} needs you",
                       "It couldn't be scored automatically. Score it by hand on the board.")]
        case "stage.scored":
            score = data.get("score")
            words = f"Score {float(score):g} of 100." if score is not None else "Scored."
            node = str(data.get("node_type"))
            what = SCORED.get(node, "Resume analysed")
            many = SCORED_MANY.get(node, SCORED_MANY["resume_analysis"])
            return [routine("stage_scored", f"{what} for {role}", f"{words} Review the evidence on the board.",
                            many, "Review the scores and their evidence on the board.", group=node)]
        case "stage.invited" if data.get("node_type") == "outcome":
            return [user("stage_invited", f"You're through to the final decision for {role}",
                         "Everyone gets a decision and feedback when the role closes.")]
        case "stage.invited" if data.get("node_type") == "online_assessment":
            due = f" Start it by {_ist(data['deadline'])}." if data.get("deadline") else ""
            return [user("stage_invited", f"You're invited to the online assessment for {role}",
                         f"It's timed and the clock starts when you press Start, so pick a quiet moment.{due}")]
        case "stage.invited" if data.get("node_type") == "take_home":
            due = f" Hand it in by {_ist(data['deadline'])}." if data.get("deadline") else ""
            return [user("stage_invited", f"You're invited to the take-home assignment for {role}",
                         f"Read the brief, do the work in your own time, then hand in a public GitHub repository or a "
                         f"document.{due}")]
        case "stage.invited" if data.get("node_type") == "ai_interview":
            due = f" Start it by {_ist(data['deadline'])}." if data.get("deadline") else ""
            return [user("stage_invited", f"You're invited to the AI interview for {role}",
                         "An AI interviewer talks with you about your experience in a voice call. "
                         f"It's timed from when you start, so pick a quiet moment.{due}")]
        case "stage.invited":
            step = INVITES.get(str(data.get("node_type")), "the next step")
            due = f" Due by {_ist(data['deadline'])}." if data.get("deadline") else ""
            return [user("stage_invited", f"You're invited to {step} for {role}", f"Open it when you're ready.{due}")]
    return []
