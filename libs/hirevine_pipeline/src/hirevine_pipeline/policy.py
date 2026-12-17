"""Rules for discriminatory requirements in a job description or pipeline text.

The builder's `jd_policy_check` graph runs these rules and a model, and keeps only flags whose quote
really is in the text. The listing service runs the rules again on every edit and before publishing,
so a new biased line can't be added after the chat checked the JD. Publishing is blocked until each
open flag is edited away or confirmed by the manager as a legitimate requirement.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel

Category = Literal["age", "gender", "nationality", "language", "religion", "caste", "marital_status",
                   "disability", "appearance", "other"]

CATEGORY_LABELS: dict[str, str] = {
    "age": "Age", "gender": "Gender", "nationality": "Nationality or origin", "language": "Native speaker",
    "religion": "Religion", "caste": "Caste or community", "marital_status": "Marital or family status",
    "disability": "Disability or health", "appearance": "Appearance", "other": "Other protected trait",
}


class PolicyFlag(BaseModel):
    """A line that may screen on a protected trait. `quote` is exact text from `field`."""

    field: str
    quote: str
    category: Category
    reason: str
    suggestion: str
    source: Literal["rules", "model"] = "rules"

    @property
    def key(self) -> str:
        return flag_key(self.field, self.quote)


def flag_key(field: str, quote: str) -> str:
    return f"{field}|{' '.join(quote.casefold().split())}"


_W = r"(?<![\w-])"
_E = r"(?![\w-])"

_AGE_LIMIT = "Sets an age limit."
_AGE_FIX = "Describe the experience the role needs instead, for example “3+ years of backend experience”."
_BOUND = r"(?:below|under|between|upto|up to|less than|not more than|max(?:imum)?|min(?:imum)?)"

# (category, pattern, reason, suggestion). Patterns match whole phrases, case-insensitive.
RULES: list[tuple[Category, str, str, str]] = [
    ("age", rf"{_W}(?:age[d]?|aged between|age limit|age group|age:?)\s*(?:of\s*)?{_BOUND}?\s*\d{{2}}"
            rf"(?:\s*(?:-|to|and)\s*\d{{2}})?(?:\s*(?:years|yrs))?{_E}", _AGE_LIMIT, _AGE_FIX),
    ("age", rf"{_W}(?:below|under|over|above)\s+the\s+age\s+of\s+\d{{2}}{_E}|"
            rf"{_W}(?:below|under|over|above)\s+\d{{2}}\s*(?:years|yrs)?\s*(?:of\s+age|old){_E}", _AGE_LIMIT, _AGE_FIX),
    ("age", rf"{_W}(?:young(?:er)?|youthful)\s+(?:and\s+\w+\s+)?(?:candidates?|people|team|professionals?|"
            rf"graduates?|talent|blood|energetic){_E}",
     "Asks for young candidates.", "Describe the skill or trait you need, for example “energetic and curious”."),
    ("age", rf"{_W}recent(?:ly)?\s+graduat\w*\s+only{_E}|{_W}digital natives?{_E}",
     "Can exclude older candidates.", "Say what the role needs, for example “comfortable with modern web tooling”."),
    ("gender", rf"{_W}(?:male|female|men|women|boys?|girls?|ladies|gentlemen)\s+(?:candidates?|applicants?|only|"
               rf"preferred|required|engineers?|developers?){_E}",
     "Asks for a gender.", "Remove the gender; describe the work instead."),
    ("gender", rf"{_W}only\s+(?:male|female|men|women|boys|girls|ladies){_E}",
     "Asks for a gender.", "Remove the gender; describe the work instead."),
    ("gender", rf"{_W}(?:he|she)\s+(?:will|should|must|is expected to){_E}",
     "Assumes the candidate's gender.", "Use “you” or “they”, for example “you will own the payments service”."),
    ("nationality", rf"{_W}(?:\w+\s+)?(?:nationals?|citizens?)\s+only{_E}|{_W}must be (?:an?\s+)?(?:\w+\s+)?"
                    rf"(?:national|citizen){_E}|{_W}(?:local|native)\s+(?:candidates?\s+)?(?:of|from)\s+\w+\s+only{_E}",
     "Restricts by nationality or origin.",
     "Ask only for the legal right to work where the job is, for example “must be eligible to work in India”."),
    ("language", rf"{_W}native\s+(?:\w+\s+)?speakers?{_E}|{_W}mother[\s-]tongue{_E}",
     "“Native speaker” screens on origin, not ability.",
     "Name the level you need, for example “fluent written and spoken English”."),
    ("religion", rf"{_W}(?:hindu|muslim|christian|sikh|jain|buddhist|parsi|jewish)\s+(?:candidates?|only|preferred|"
                 rf"applicants?){_E}",
     "Screens on religion.", "Remove the religion."),
    ("caste", rf"{_W}(?:brahmin|kshatriya|vaishya|shudra|dalit|upper[\s-]caste|lower[\s-]caste|same\s+community|"
              rf"(?:from|of)\s+(?:a\s+)?(?:good|respectable)\s+family){_E}",
     "Screens on caste or community.", "Remove the caste or community requirement."),
    ("marital_status", rf"{_W}(?:unmarried|single|married|bachelors?|spinsters?)\s+(?:candidates?|only|preferred|"
                       rf"applicants?|men|women){_E}|{_W}no\s+(?:kids|children|family\s+commitments){_E}|"
                       rf"{_W}not\s+planning\s+(?:a\s+family|to\s+have\s+children){_E}",
     "Screens on marital or family status.",
     "Describe the availability the role needs, for example “able to travel 2 weeks a month”."),
    ("disability", rf"{_W}(?:able[\s-]bodied|physically\s+fit|no\s+disabilit(?:y|ies)|perfect\s+(?:health|eyesight)|"
                   rf"sound\s+health){_E}",
     "Screens on disability or health.", "Name the essential task instead, for example “able to visit client sites”."),
    ("appearance", rf"{_W}(?:good[\s-]looking|attractive|fair[\s-](?:skinned|complexion)|pleasing\s+personality|"
                   rf"presentable\s+looks|height\s+(?:of\s+)?(?:at\s+least\s+)?\d){_E}",
     "Screens on appearance.", "Remove it, or describe the client-facing skill you need."),
]

_COMPILED = [(c, re.compile(p, re.IGNORECASE), r, s) for c, p, r, s in RULES]


def scan(field: str, text: str) -> list[PolicyFlag]:
    """Rule-based flags in `text`, one per matched span, in order of appearance."""
    seen: set[tuple[int, int]] = set()
    flags: list[tuple[int, PolicyFlag]] = []
    for category, pattern, reason, suggestion in _COMPILED:
        for m in pattern.finditer(text or ""):
            span = (m.start(), m.end())
            if any(s <= span[0] < e or s < span[1] <= e for s, e in seen):
                continue
            seen.add(span)
            flags.append((m.start(), PolicyFlag(field=field, quote=m.group(0).strip(), category=category,
                                                reason=reason, suggestion=suggestion)))
    return [f for _, f in sorted(flags, key=lambda x: x[0])]


def quote_in(text: str, quote: str) -> bool:
    """The evidence check for flags: the quote must appear in the text (whitespace and case relaxed)."""
    norm = " ".join(quote.casefold().split())
    return bool(norm) and norm in " ".join((text or "").casefold().split())


def merge(*groups: list[PolicyFlag]) -> list[PolicyFlag]:
    """Flags from several sources, without duplicates (same field and quote)."""
    out: dict[str, PolicyFlag] = {}
    for group in groups:
        for f in group:
            out.setdefault(f.key, f)
    return list(out.values())
