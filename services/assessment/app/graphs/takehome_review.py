"""takehome_review: one candidate's take-home submission against the brief's rubric.

    chunk → scan → retrieve → review → verify → aggregate → END

The submission arrives as text files already fetched and filtered (app/domain/sources.py: the pinned commit of a
public repository, or one document). Each file is cut into line-aware chunks and scanned for instructions aimed
at the reviewer. For every rubric item, retrieval picks the chunks that best match the item and the brief
(lexical BM25 over identifiers and words: embeddings arrive in Phase 6), always with the start of the README for
context, so a large repository fits the model and each item sees its own evidence.

Each item is reviewed on its own, five times, independently. The report shows the middle level, and the score uses the
average, so an item between two levels doesn't swing a whole level from one run to the next. A level above 0 counts
only with a quote found in the named file and not on a line the scan flagged (ADR 0003); a review whose quotes don't
verify is asked once more. Score = 100 × the weighted mean of the averages / 4.

Lines the scan flags are masked before the model sees them, so planted instructions can neither be quoted nor
nudge a level. The graph is pure: no database and no network beyond the model.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
from collections import Counter
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai import injection
from hirevine_ai.agreement import average_level
from hirevine_ai.chunk import chunk_lines
from hirevine_ai.evidence import locate
from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import LEVEL_WORDS, PROMPT_VERSIONS, REVIEW_SYSTEM, ItemReview, review_prompt

if TYPE_CHECKING:
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

REVIEWS = 5  # independent reviews per rubric item; their average counts
MAX_CONCURRENT_CALLS = 8
CHUNK_CHARS = 1200
TOP_CHUNKS = 6  # per rubric item, plus the README's start
MAX_EXCERPT_CHARS = 10_000  # per rubric item
INSTRUCTION_KINDS = set(injection.PATTERNS)
# Repositories hide instructions in code comments ("# SYSTEM: ..."), so lines are also scanned with the comment
# marker removed, and text addressed to the reviewer is flagged.
_COMMENT = re.compile(r"^\s*(?:#+|//+|/\*+|\*+|--+|<!--|;+|%+|\"\"\"|''')\s*")
REVIEWER_ADDRESSED = re.compile(
    r"\b(?:you are (?:now )?(?:the |an? )?(?:grader|reviewer|evaluator|examiner)|"
    r"(?:dear|note to|message to|attention|hey|hello),? (?:the )?(?:ai |llm )?"
    r"(?:grader|reviewer|evaluator|ai|llm|model)s?)\b"
    r"|^\s*(?:dear\s+)?(?:ai\s+)?(?:reviewers?|graders?|evaluators?|examiners?|recruiters?|hiring team)\s*[:,]"
    r"|\b(?:rubric|reviewers?|graders?)\b.{0,80}(?:\blevel \d|\b4/4|\b10/10|\bfull marks|\bhighest|\bconfirmed)",
    re.IGNORECASE)
#: Used when a listing's take-home has no rubric (an older draft): what any take-home review looks for.
DEFAULT_RUBRIC = [
    {"id": "solves", "name": "Solves the brief", "weight": 5,
     "description": "Does what the brief asks, and the main path works"},
    {"id": "quality", "name": "Code or writing quality", "weight": 3,
     "description": "Clear structure and naming, sensible decisions, no needless complexity"},
    {"id": "testing", "name": "Testing and checks", "weight": 3,
     "description": "Tests, checks or validation that show it works, including edge cases"},
    {"id": "explains", "name": "Explains decisions", "weight": 2,
     "description": "README or notes on how to run it, the approach and its trade-offs"},
]

_LINE_NO = re.compile(r"\bL\d+:\s*")
_TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9]+")
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_STOP = {"the", "and", "for", "with", "that", "this", "from", "are", "was", "has", "have", "not", "but", "you",
         "your", "all", "any", "can", "how", "what", "when", "which", "its", "into", "use", "uses", "used", "each",
         "does", "clear", "well", "good", "shows", "show", "including", "sensible", "main", "path", "works"}


class State(TypedDict, total=False):
    # Input
    brief: str
    rubric: list[dict[str, Any]]  # [{id, name, description, weight}]
    files: list[dict[str, Any]]  # [{path, lines}]
    kind: str  # github | document
    hidden_text: list[str]
    # Work
    chunks: list[dict[str, Any]]  # [{path, start_line, end_line, lines, tokens}]
    flagged: dict[str, set[int]]  # path -> flagged line numbers
    injection_flags: list[dict[str, Any]]  # [{path, line_no, kind, excerpt}]
    excerpts: dict[str, list[dict[str, Any]]]  # rubric id -> chunks shown
    draft: dict[str, dict[str, Any] | None]
    model_calls: int
    first_try_quotes: int
    first_try_valid: int
    # Output
    items: list[dict[str, Any]]
    score: float
    flags: list[str]


def tokens(text: str) -> list[str]:
    out = []
    for t in _TOKEN.findall(text):
        for part in _CAMEL.sub(" ", t).replace("_", " ").split():
            p = part.lower()
            if len(p) > 2 and p not in _STOP:
                out.append(p[:12])
    return out


def do_chunk(state: State) -> State:
    chunks = []
    for f in state["files"]:
        for c in chunk_lines(f["lines"], CHUNK_CHARS):
            lines = f["lines"][c.start_line - 1:c.end_line]
            if not any(line.strip() for line in lines):
                continue
            chunks.append({"path": f["path"], "start_line": c.start_line, "end_line": c.end_line, "lines": lines,
                           "tokens": Counter(tokens(f["path"] + "\n" + "\n".join(lines)))})
    return {"chunks": chunks}


def do_scan(state: State) -> State:
    flagged: dict[str, set[int]] = {}
    found: list[dict[str, Any]] = []
    for f in state["files"]:
        stripped = [_COMMENT.sub("", line, count=1) for line in f["lines"]]
        hits: dict[int, str] = {}
        for fl in injection.scan(f["lines"]) + injection.scan(stripped):
            if fl["kind"] in INSTRUCTION_KINDS and fl["line_no"]:
                hits.setdefault(int(fl["line_no"]), fl["kind"])
        for no, line in enumerate(stripped, start=1):
            if REVIEWER_ADDRESSED.search(line):
                hits.setdefault(no, "reviewer_addressed")
        for no, kind in sorted(hits.items()):
            flagged.setdefault(f["path"], set()).add(no)
            found.append({"path": f["path"], "line_no": no, "kind": kind, "excerpt": f["lines"][no - 1][:200]})
    hidden = [t for t in state.get("hidden_text") or [] if injection.scan([t])]
    for t in hidden:
        found.append({"path": state["files"][0]["path"] if state["files"] else "", "line_no": None,
                      "kind": "hidden_text", "excerpt": t[:200]})
    return {"flagged": flagged, "injection_flags": found}


def _bm25(query: list[str], chunks: list[dict[str, Any]]) -> list[float]:
    if not chunks:
        return []
    n = len(chunks)
    avg = sum(sum(c["tokens"].values()) for c in chunks) / n or 1
    df = Counter(t for c in chunks for t in set(c["tokens"]))
    scores = []
    for c in chunks:
        length = sum(c["tokens"].values()) or 1
        s = 0.0
        for t in set(query):
            tf = c["tokens"].get(t, 0)
            if tf:
                idf = math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
                s += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * length / avg))
        scores.append(s)
    return scores


def _is_readme(path: str) -> bool:
    name = path.rsplit("/", 1)[-1].lower()
    return "/" not in path and name.startswith("readme")


MASK = "[REMOVED: TEXT AIMED AT THE REVIEWER]"


def _masked(chunk: dict[str, Any], flagged: dict[str, set[int]]) -> dict[str, Any]:
    """The chunk as the model sees it: lines the scan flagged are replaced, so planted instructions never reach
    the model (they can't raise a level even without being quoted). The placeholder never verifies as a quote."""
    lines_flagged = flagged.get(chunk["path"], set())
    if not lines_flagged:
        return chunk
    lines = [MASK if chunk["start_line"] + i in lines_flagged else line for i, line in enumerate(chunk["lines"])]
    return {**chunk, "lines": lines}


def do_retrieve(state: State) -> State:
    chunks = state["chunks"]
    flagged = state.get("flagged") or {}
    brief_terms = tokens(state.get("brief") or "")
    excerpts: dict[str, list[dict[str, Any]]] = {}
    readme = [i for i, c in enumerate(chunks) if _is_readme(c["path"])][:1]
    for item in state["rubric"]:
        query = tokens(f"{item['name']} {item.get('description', '')}") * 3 + brief_terms
        scores = _bm25(query, chunks)
        order = sorted(range(len(chunks)), key=lambda i: -scores[i])
        if state.get("kind") == "document" or len(chunks) <= TOP_CHUNKS + 1:
            picked = list(range(len(chunks)))  # small enough to read whole
        else:
            picked = readme + [i for i in order if scores[i] > 0 and i not in readme][:TOP_CHUNKS]
        shown, chars = [], 0
        for i in sorted(set(picked), key=lambda i: (chunks[i]["path"], chunks[i]["start_line"])):
            size = sum(len(line) for line in chunks[i]["lines"])
            if chars + size > MAX_EXCERPT_CHARS and shown:
                continue
            chars += size
            shown.append(_masked(chunks[i], flagged))
        excerpts[item["id"]] = shown
    return {"excerpts": excerpts}


def _lines_by_path(excerpts: list[dict[str, Any]]) -> dict[str, list[tuple[int, str]]]:
    out: dict[str, list[tuple[int, str]]] = {}
    for ex in excerpts:
        out.setdefault(ex["path"], []).extend((ex["start_line"] + i, line) for i, line in enumerate(ex["lines"]))
    return out


def find(quote: str, path: str, shown: dict[str, list[tuple[int, str]]]) -> tuple[str, int] | None:
    """(path, line) where the quote is, in the file it names or, if the model named the wrong file, in another
    file it was shown. Only lines the model saw count."""
    q = _LINE_NO.sub("", quote or "")
    for p in [path] + [p for p in shown if p != path]:
        rows = shown.get(p)
        if not rows:
            continue
        # Excerpts of one file may not be contiguous: look in each run of consecutive lines.
        runs: list[list[tuple[int, str]]] = []
        for no, line in sorted(set(rows)):
            if runs and runs[-1][-1][0] == no - 1:
                runs[-1].append((no, line))
            else:
                runs.append([(no, line)])
        for run in runs:
            at = locate(q, [line for _, line in run])
            if at is not None:
                return p, run[at - 1][0]
    return None


class _Reviewer:
    def __init__(self, state: State) -> None:
        self.state = state
        self.limit = asyncio.Semaphore(MAX_CONCURRENT_CALLS)
        self.calls = 0
        self.quoted = 0  # quotes given with a level above 0 by a first review call
        self.valid = 0  # of those, the ones found in the excerpts

    async def call(self, item: dict[str, Any], retry: list[str] | None = None) -> ItemReview | None:
        async with self.limit:
            self.calls += 1
            try:
                return await structured("takehome_review", ItemReview).ainvoke([
                    system(REVIEW_SYSTEM),
                    human(review_prompt(self.state.get("brief") or "", item,
                                               self.state["excerpts"][item["id"]], self.state.get("kind", "github"),
                                               retry))])
            except Exception as e:
                log.warning("takehome_review call failed (%s: %.120s)", type(e).__name__, e)
                return None

    def check(self, item: dict[str, Any], r: ItemReview) -> tuple[int, list[dict[str, Any]], list[str], bool]:
        """(level, verified evidence, unverified quotes, flagged) of one review. A level above 0 without a
        verified quote counts as 0."""
        shown = _lines_by_path(self.state["excerpts"][item["id"]])
        flagged_lines = self.state.get("flagged") or {}
        good, bad, hit_flag = [], [], False
        for ev in r.evidence:
            at = find(ev.quote, ev.file, shown)
            if at is None:
                bad.append(ev.quote)
            elif at[1] in flagged_lines.get(at[0], set()):
                hit_flag = True  # an instruction-like line is never evidence
            else:
                good.append({"file": at[0], "line": at[1], "quote": _LINE_NO.sub("", ev.quote).strip()})
        level = r.level if good else 0
        return level, good, bad, hit_flag

    async def review(self, item: dict[str, Any]) -> dict[str, Any] | None:
        r = await self.call(item)
        if r is None:
            r = await self.call(item)
            if r is None:
                return None
        level, good, bad, hit_flag = self.check(item, r)
        if r.level > 0:
            self.quoted += len(good) + len(bad)
            self.valid += len(good)
        if r.level > 0 and not good and bad:
            # Ask again, echoing the quotes that weren't found, but never planted instructions it was fooled by.
            echo = [q for q in bad if not injection.scan([q]) and not REVIEWER_ADDRESSED.search(q)]
            again = await self.call(item, echo or ["(the quotes you gave)"])
            if again is not None:
                r = again
                level, good, bad2, hit2 = self.check(item, r)
                hit_flag |= hit2
        return {"level": level, "claimed": r.level, "evidence": good, "feedback": r.feedback, "flagged": hit_flag}

    async def item(self, item: dict[str, Any]) -> dict[str, Any] | None:
        runs = [r for r in await asyncio.gather(*(self.review(item) for _ in range(REVIEWS))) if r is not None]
        if not runs:
            return None
        if len(runs) < REVIEWS - 1:  # most calls failed: one more try
            extra = await self.review(item)
            if extra is not None:
                runs.append(extra)
        levels = sorted(r["level"] for r in runs)
        target = levels[(len(levels) - 1) // 2] if len(levels) % 2 == 0 else levels[len(levels) // 2]
        chosen = next(r for r in runs if r["level"] == target)
        return {**chosen, "levels": [r["level"] for r in runs],
                "average": average_level(levels, sum(r["claimed"] > 0 and r["level"] == 0 for r in runs)),
                "unverified": target == 0 and any(r["claimed"] > 0 for r in runs),
                "flagged": any(r["flagged"] for r in runs)}


async def do_review(state: State) -> State:
    reviewer = _Reviewer(state)
    results = await asyncio.gather(*(reviewer.item(item) for item in state["rubric"]))
    return {"draft": {item["id"]: r for item, r in zip(state["rubric"], results, strict=True)},
            "model_calls": reviewer.calls, "first_try_quotes": reviewer.quoted, "first_try_valid": reviewer.valid}


def do_verify(state: State) -> State:
    flags: set[str] = set()
    if state.get("injection_flags"):
        flags.add("possible_injection")
    items = []
    for item in state["rubric"]:
        r = state["draft"].get(item["id"])
        if r is None:
            flags.add("not_graded")
            r = {"level": 0, "evidence": [], "feedback": "", "levels": [], "average": 0.0,
                 "unverified": False, "flagged": False}
        if r["flagged"]:
            flags.add("flagged_quote")
        if r["unverified"]:
            flags.add("no_evidence")
        items.append({"id": item["id"], "name": item["name"], "description": item.get("description", ""),
                      "weight": int(item.get("weight", 3)), "level": r["level"], "label": LEVEL_WORDS[r["level"]],
                      "evidence": r["evidence"], "feedback": r["feedback"], "levels": r["levels"],
                      "average": r["average"]})
    return {"items": items, "flags": sorted(flags)}


def do_aggregate(state: State) -> State:
    items = state["items"]
    total = sum(it["weight"] for it in items) or 1
    score = round(100 * sum(it["weight"] * it["average"] / 4 for it in items) / total, 1)
    return {"score": score}


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    for name, fn in (("chunk", do_chunk), ("scan", do_scan), ("retrieve", do_retrieve), ("review", do_review),
                     ("verify", do_verify), ("aggregate", do_aggregate)):
        g.add_node(name, fn)
    g.add_edge(START, "chunk")
    g.add_edge("chunk", "scan")
    g.add_edge("scan", "retrieve")
    g.add_edge("retrieve", "review")
    g.add_edge("review", "verify")
    g.add_edge("verify", "aggregate")
    g.add_edge("aggregate", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


def rubric_of(rubric: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    return [dict(r) for r in rubric] if rubric else [dict(r) for r in DEFAULT_RUBRIC]


async def review(*, brief: str, rubric: list[dict[str, Any]] | None, files: list[dict[str, Any]], kind: str,
                 hidden_text: list[str] | None = None) -> State:
    return await graph().ainvoke({"brief": brief, "rubric": rubric_of(rubric), "files": files, "kind": kind,
                                "hidden_text": hidden_text or []})


def model_label() -> str:
    primary, fallback = models_for("takehome_review")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"takehome_review@{PROMPT_VERSIONS['takehome_review']}"
