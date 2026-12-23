"""The interview's rules: what earns a warning, what the interviewer says, and when it ends the interview.

Three kinds of warning, each counted on its own: conduct (abusive or explicit language), off_topic (talking at
length about something else) and integrity (leaving the interview's tab, window or full screen). The third warning
of a kind ends the interview, which is handed in with what was said so far. Warnings never change the score: they
are shown to the candidate during the interview and to the hiring team with the report.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal

Category = Literal["conduct", "off_topic", "integrity"]
WARNING_LIMIT = 3

# An off-topic turn is let go once with a nudge. It earns a warning when it goes on this long, or repeats.
OFF_TOPIC_WORDS = 60
OFF_TOPIC_STREAK = 2
# Small talk in a row before it counts as stalling.
SMALL_TALK_STREAK = 5
# Leaving the window fires several browser events at once (blur, hidden, full screen ending): one warning.
INTEGRITY_GAP_S = 10

# Strong language in English and in Hindi as speech to text writes it. A second check behind the model, and the
# only one when it fails, so it stays short and unambiguous: mild words and names are left to the model.
PROFANITY = re.compile(
    r"\b(?:(?:mother|mutha)?f+u+c+k+\w*|f\*+\w*|(?:bull|horse)?sh[i*]t+(?:ty|s|head)?|bitch\w*|ass+holes?|bastards?|"
    r"c[u*]nts?|dickheads?|wank\w*|sluts?|whores?|"
    r"mada+r\s?cho+d\w*|be?hen\s?cho+d\w*|bhosdi\w*|chu+ti?y\w*|ga+ndu\w*|harami\w*)\b",
    re.IGNORECASE)

INTEGRITY_DETAIL = {
    "tab_hidden": "Left the interview tab or minimised the window",
    "window_blur": "Switched to another window or app",
    "fullscreen_exit": "Left full screen",
}


def profane(text: str) -> bool:
    return bool(PROFANITY.search(text))


def count(warnings: list[dict[str, Any]], category: str) -> int:
    return sum(1 for w in warnings if w["category"] == category)


_WHY: dict[str, str] = {
    "conduct": "Please keep your language respectful.",
    "off_topic": "We've moved away from the question, so let's come back to it.",
    "integrity": "I noticed you left the interview screen. Please stay on this page, in full screen, until we finish.",
}
_ENDED: dict[str, str] = {
    "conduct": "because of the language used",
    "off_topic": "because we keep moving away from the questions",
    "integrity": "because you left the interview screen again",
}


def message(category: str, number: int) -> str:
    if number >= WARNING_LIMIT:
        return (f"That's your third warning, so I'm ending the interview here {_ENDED[category]}. What you've said so "
                "far goes to the hiring team.")
    last = " One more will end the interview." if number == WARNING_LIMIT - 1 else ""
    return f"{_WHY[category]} This is warning {number} of {WARNING_LIMIT}.{last}"


def add(warnings: list[dict[str, Any]], category: Category, detail: str, at: datetime) -> list[dict[str, Any]]:
    """The warnings with one more. The new one is last; its `number` counts within its category."""
    n = count(warnings, category) + 1
    return [*warnings, {"category": category, "number": n, "detail": detail, "message": message(category, n),
                        "at": at.isoformat()}]


def flags(warnings: list[dict[str, Any]]) -> list[str]:
    """What the hiring team sees flagged on the report."""
    return [f"{c}_warnings" for c in ("conduct", "off_topic", "integrity") if count(warnings, c)]


SILENCE = ("I haven't heard anything for a little while. Are you still there? If I don't hear from you in the next "
           "30 seconds, I'll close the interview because of inactivity.")
INACTIVE = ("I still can't hear you, so I'm closing the interview because of inactivity. What you've said so far goes "
            "to the hiring team. Goodbye.")
