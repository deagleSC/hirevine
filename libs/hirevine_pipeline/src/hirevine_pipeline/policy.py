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
    #: Neutral words to put in the quote's place, when the model wrote some. Rule flags work theirs out.
    replacement: str = ""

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


# ---- the suggested fix --------------------------------------------------------------------------


class Fix(BaseModel):
    """One edit that clears a flag: the sentence as it is and as it would read. `after` is empty when the whole
    sentence goes."""

    before: str
    after: str


_BULLET = re.compile(r"^\s*(?:[-*•–]|\d+[.)])?\s*")
_SENTENCE_END = re.compile(r"[.!?](?=\s)")
#: Words that single people out in front of a neutral noun: the noun can stay.
_QUALIFIER = re.compile(
    r"^(?:male|female|men|women|young(?:er)?(?:\s+and\s+\w+)?|youthful|hindu|muslim|christian|sikh|jain|buddhist|parsi|"
    r"jewish|unmarried|single|married)\s+(?=(?:candidates?|applicants?|people|team|professionals?|graduates?|talent|"
    r"engineers?|developers?)$)", re.I)


def _replacement(flag: PolicyFlag, sentence: str) -> str:
    """Neutral words for the quote, or "" to drop the sentence (or its item in a list)."""
    if flag.replacement.strip():
        return flag.replacement.strip()
    quote = " ".join(flag.quote.split())
    if flag.category == "language":
        quote = re.sub(r"\bmother[\s-]tongue\b", "fluency", quote, flags=re.I)
        return re.sub(r"\bnative\b", "fluent", quote, flags=re.I)
    if flag.category == "nationality" and re.search(r"national|citizen", quote, re.I):
        return "must be eligible to work in the job's location"
    if pronoun := re.match(r"(?:he|she)\s+(will|should|must|is expected to)$", quote, re.I):
        verb = pronoun.group(1).lower()
        return "you are expected to" if verb.startswith("is") else f"you {verb}"
    # "Male engineers who can run a team" keeps its job-related part; "Male candidates preferred" has none.
    if _QUALIFIER.match(quote) and len(sentence.split()) - len(quote.split()) >= 4:
        return _QUALIFIER.sub("", quote)
    return ""


def fix(text: str, flag: PolicyFlag) -> tuple[Fix, str] | None:
    """The suggested edit for a flag, and the text with it made. None when the flag has no safe edit: its quote is
    gone, or the new wording would be flagged too."""
    words = flag.quote.split()
    found = re.search(r"\s+".join(re.escape(w) for w in words), text, re.I) if words else None
    if found is None:
        return None
    line_start = text.rfind("\n", 0, found.start()) + 1
    line_end = text.find("\n", found.end())
    line_end = len(text) if line_end < 0 else line_end
    bullet = _BULLET.match(text[line_start:line_end])
    body = line_start + (bullet.end() if bullet else 0)
    start = min(max([body, *(m.end() for m in _SENTENCE_END.finditer(text, body, found.start()))]), found.start())
    while start < found.start() and text[start].isspace():
        start += 1
    after_quote = _SENTENCE_END.search(text, found.end(), line_end)
    end = after_quote.end() if after_quote else line_end
    before = text[start:end].rstrip()
    end = start + len(before)

    new = _replacement(flag, before)
    if new:
        if found.group(0)[:1].isupper():
            new = new[:1].upper() + new[1:]
        after = text[start:found.start()] + new + text[found.end():end]
    else:
        items = before.rstrip(".").split(",")
        keep = [i for i in items if not quote_in(i, flag.quote)]
        # One item of a list goes on its own; anything shorter goes whole.
        after = ",".join(keep).strip() + ("." if before.endswith(".") else "") if len(items) > 2 and keep else ""
        after = after[:1].upper() + after[1:]
    if scan(flag.field, after):
        return None
    if after:
        return Fix(before=before, after=after), text[:start] + after + text[end:]
    rest = (text[body:start] + text[end:line_end]).strip()
    if rest:
        joined = (text[body:start].rstrip() + " " + text[end:line_end].lstrip()).strip()
        return Fix(before=before, after=""), text[:body] + joined + text[line_end:]
    return Fix(before=before, after=""), text[:line_start] + text[min(line_end + 1, len(text)):]
