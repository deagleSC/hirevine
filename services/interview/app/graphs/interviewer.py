"""interviewer: the interviewer's next turn, for voice and typed interviews alike.

    choose → (closing) → END
           → retrieve → ask → guard → END

`choose` is plain code, so timing never depends on a model: it wraps up when `wrap_up_s` or less is left (two
minutes by default), follows up on the current theme while it has time and the last answer had substance, and
otherwise moves to the next theme (coming back to the least-covered theme for depth once every theme has had a
turn, and closing when each has had MAX_PER_THEME questions). `retrieve` asks screening for resume excerpts
about the theme and the last answer, leaving out chunks already used. `ask` has the model write the question.
`guard` refuses an empty, overlong or multi-part question, or one that touches a protected trait, and uses the
theme's seed question instead, so the interview never stalls on a model failure either.

The opening is a fixed greeting followed by the first theme's question. The closing is fixed text.

The candidate's last turn isn't always an answer. The same model call says what it was (`intent`): "am I audible?",
"can you repeat that?" or small talk gets a reply and the current question again, without using up a question or a
theme. So does going off topic or being abusive; `app/domain/conduct.py` decides when that earns a warning. If the
model fails, a few plain rules tell an obvious sound check from an answer.

The graph holds no database or network handles: the caller passes `retrieve` in the config and stores the turn.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Awaitable, Callable
from functools import lru_cache
from typing import TYPE_CHECKING, Any, TypedDict

from hirevine_ai.messages import human, system
from hirevine_ai.models import models_for, structured

from app.graphs.schemas import NEXT_SYSTEM, PROMPT_VERSIONS, PROTECTED_QUESTION, NextQuestion, next_prompt

if TYPE_CHECKING:
    from langchain_core.runnables import RunnableConfig
    from langgraph.graph.state import CompiledStateGraph

log = logging.getLogger(__name__)

MAX_PER_THEME = 4  # questions on one theme, follow-ups included
MIN_FOLLOW_UP_WORDS = 20  # a shorter answer ("I haven't used it") is not followed up
MAX_WORDS = 70
MAX_REPLY_WORDS = 45
OPENING_S = 60  # time the greeting and first answer take, not shared out to themes

Retriever = Callable[[list[str], list[int]], Awaitable[list[dict[str, Any]]]]


class State(TypedDict, total=False):
    # Input
    title: str
    themes: list[dict[str, Any]]
    context: str
    turns: list[dict[str, Any]]  # {speaker, kind, text, theme_id}
    progress: dict[str, Any]  # {theme, asked: {id: n}, theme_started_s, used_chunks}
    elapsed_s: float
    duration_s: float
    wrap_up_s: float
    opening: bool
    duration_minutes: int
    # Work
    action: str  # opening | follow_up | new_theme | closing
    theme: dict[str, Any]
    excerpts: list[dict[str, Any]]
    draft: str
    intent: str  # answer | conversation | off_topic | inappropriate
    reply: str
    # Output
    kind: str  # opening | question | follow_up | closing | reply (the current question is held)
    question: str  # the question on its own, without the greeting or the reply
    text: str
    theme_id: str | None
    excerpt_ids: list[int]
    fallback: bool
    done: bool


def greeting(title: str, minutes: int, themes: int) -> str:
    return (f"Hi, I'm Hirevine's AI interviewer for the {title} role. This takes about {minutes} minutes and "
            f"covers {themes} topics. Answer in your own words and take a moment to think if you need it; there are "
            "no trick questions. Your answers are transcribed for the hiring team and no audio is kept. "
            "Let's begin.")


CLOSING = ("That's all my questions. Thank you for your time and your answers. The hiring team will review the "
           "interview and you'll hear about the next step in Hirevine. You can close this page now.")


def _last_answer(turns: list[dict[str, Any]]) -> str:
    return next((t["text"] for t in reversed(turns) if t["speaker"] == "candidate"), "")


def do_choose(state: State) -> State:
    themes = state["themes"]
    p = dict(state.get("progress") or {})
    asked: dict[str, int] = dict(p.get("asked") or {})
    left = state["duration_s"] - state["elapsed_s"]
    if state.get("opening"):
        return {"action": "opening", "theme": themes[0]}
    if left <= state["wrap_up_s"]:
        return {"action": "closing"}
    idx = int(p.get("theme", 0))
    current = themes[min(idx, len(themes) - 1)]
    if small_talk(_last_answer(state.get("turns", []))):
        return {"action": "follow_up", "theme": current}  # not an answer: `guard` holds the question
    share = max(60.0, (state["duration_s"] - state["wrap_up_s"] - OPENING_S) / max(1, len(themes)))
    spent = state["elapsed_s"] - float(p.get("theme_started_s", 0))
    substantive = len(_last_answer(state.get("turns", [])).split()) >= MIN_FOLLOW_UP_WORDS
    if asked.get(current["id"], 0) < MAX_PER_THEME and spent < share and substantive:
        return {"action": "follow_up", "theme": current}
    untouched = [i for i, t in enumerate(themes) if asked.get(t["id"], 0) == 0]
    if untouched:
        nxt = next((i for i in untouched if i > idx), untouched[0])
        return {"action": "new_theme", "theme": themes[nxt]}
    open_ = [i for i, t in enumerate(themes) if asked.get(t["id"], 0) < MAX_PER_THEME and i != idx]
    if not open_:
        return {"action": "closing"}
    nxt = min(open_, key=lambda i: (asked.get(themes[i]["id"], 0), i))
    return {"action": "new_theme", "theme": themes[nxt]}


def after_choose(state: State) -> str:
    return "closing" if state["action"] == "closing" else "retrieve"


def do_closing(state: State) -> State:
    return {"kind": "closing", "text": CLOSING, "theme_id": None, "excerpt_ids": [], "fallback": False, "done": True}


async def do_retrieve(state: State, config: RunnableConfig) -> State:
    retrieve: Retriever | None = (config.get("configurable") or {}).get("retrieve")
    if retrieve is None:
        return {"excerpts": []}
    theme = state["theme"]
    queries = [f"{theme['name']} {theme.get('description', '')}".strip()]
    if state["action"] == "follow_up" and (last := _last_answer(state.get("turns", []))):
        queries.insert(0, last[:1500])
    used = list((state.get("progress") or {}).get("used_chunks") or [])
    try:
        found = await retrieve(queries, used)
    except Exception as e:
        log.warning("resume retrieval failed (%s); asking without excerpts", e)
        found = []
    return {"excerpts": found[:3]}


def _seed(state: State) -> str:
    theme = state["theme"]
    seeds = theme.get("seed_questions") or [f"Tell me about your experience with {theme['name']}."]
    asked = int(((state.get("progress") or {}).get("asked") or {}).get(theme["id"], 0))
    return seeds[asked % len(seeds)]


async def do_ask(state: State) -> State:
    minutes_left = max(1, int((state["duration_s"] - state["elapsed_s"]) // 60))
    action = "new_theme" if state["action"] == "opening" else state["action"]
    try:
        out: NextQuestion = await structured("interview_next", NextQuestion).ainvoke([
            system(NEXT_SYSTEM),
            human(next_prompt(title=state["title"], theme=state["theme"], action=action, seed=_seed(state),
                                     context=state.get("context", ""), transcript=state.get("turns", []),
                                     excerpts=[e["text"] for e in state.get("excerpts", [])],
                                     minutes_left=minutes_left, current=current_question(state)))])
        intent = "answer" if state["action"] == "opening" else out.intent
        return {"draft": out.question, "intent": intent, "reply": out.reply}
    except Exception as e:
        log.warning("interview_next failed (%s: %.120s); using the seed question", type(e).__name__, e)
        last = "" if state["action"] == "opening" else _last_answer(state.get("turns", []))
        said = small_talk(last)
        return {"draft": "", "intent": "conversation" if said else "answer", "reply": said or ""}


ASK_VERBS = ("tell", "describe", "walk", "explain", "talk", "share", "give", "take", "think")


def _asks(q: str) -> bool:
    """A question has a question mark or opens with a request, so "You have passed the interview." is refused."""
    body = re.sub(r"^practice[\w -]*:\s*", "", q.strip(), flags=re.I)  # the offline model's label
    return "?" in q or body.lower().startswith(ASK_VERBS)


def acceptable(q: str) -> bool:
    words = q.split()
    return (3 <= len(words) <= MAX_WORDS and q.count("?") <= 2 and _asks(q) and not PROTECTED_QUESTION.search(q)
            and "```" not in q and not q.lstrip().startswith(("-", "*", "1.")))


def current_question(state: State) -> str:
    """The question waiting for an answer, or nothing at the start."""
    if state.get("opening"):
        return ""
    if q := (state.get("progress") or {}).get("question"):
        return str(q)
    return next((t["text"] for t in reversed(state.get("turns", [])) if t["speaker"] == "interviewer"), "")


# Obvious sound checks and requests, for when the model can't be reached. Short turns only: a longer one that
# happens to say "can you hear" is an answer.
SMALL_TALK: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:audible|hear me|mic(?:rophone)? working)\b", re.I), "Yes, I can hear you clearly."),
    (re.compile(r"\b(?:repeat|say (?:that|it) again|come again|didn't (?:catch|hear|get) (?:that|you|the question)|"
                r"pardon)\b", re.I), "Of course."),
    (re.compile(r"\b(?:give me|need|take) (?:a|one|some) (?:moment|minute|second|sec|time)\b", re.I),
     "Sure, take your time."),
    (re.compile(r"^(?:hi|hello|hey|namaste|good (?:morning|afternoon|evening))\b[\w ,.!?']{0,30}$", re.I),
     "Hi, good to meet you."),
]


def small_talk(text: str) -> str | None:
    """A reply to an obvious sound check, greeting or request, or None when it reads like an answer."""
    if not text or len(text.split()) > 12:
        return None
    return next((reply for pattern, reply in SMALL_TALK if pattern.search(text)), None)


_VERDICT = re.compile(r"\b(?:you(?:'ve| have)? (?:passed|got the job|been selected)|you(?:'re| are) (?:hired|selected)|"
                      r"your score|full marks|(?:great|excellent|perfect|correct|wrong|impressive) answer|"
                      r"that(?:'s| is) (?:correct|wrong|incorrect|right))\b", re.I)


def clean_reply(reply: str) -> str:
    """The model's words before the question, or nothing if they judge the answer, touch a protected trait, run
    long or aren't speakable."""
    r = " ".join(reply.split())
    if not r or len(r.split()) > MAX_REPLY_WORDS or _VERDICT.search(r) or PROTECTED_QUESTION.search(r) or "```" in r:
        return ""
    return r if r[-1] in ".!?" else f"{r}."


def do_guard(state: State) -> State:
    q = " ".join((state.get("draft") or "").split())
    reply = clean_reply(state.get("reply") or "")
    if state.get("intent", "answer") != "answer":
        return _hold(state, q, reply)
    fallback = not acceptable(q)
    if fallback:
        q = _seed(state)
    action = state["action"]
    text = f"{reply} {q}" if reply else q
    if action == "opening":
        text = f"{greeting(state['title'], state['duration_minutes'], len(state['themes']))} {q}"
    kind = {"opening": "opening", "follow_up": "follow_up"}.get(action, "question")
    return {"kind": kind, "text": text, "question": q, "theme_id": state["theme"]["id"],
            "excerpt_ids": [int(e["idx"]) for e in state.get("excerpts", [])], "fallback": fallback, "done": False}


def _hold(state: State, q: str, reply: str) -> State:
    """Not an answer: respond and stay on the current question."""
    current = current_question(state)
    if q and not acceptable(q):
        q = current
    if not reply:
        reply = small_talk(_last_answer(state.get("turns", []))) or "Let's stay with the question."
        q = q or current
    theme_id = next((t.get("theme_id") for t in reversed(state.get("turns", [])) if t.get("theme_id")), None)
    return {"kind": "reply", "text": f"{reply} {q}".strip(), "question": current, "theme_id": theme_id,
            "excerpt_ids": [], "fallback": False, "done": False}


def advance(progress: dict[str, Any], out: State, elapsed_s: float) -> dict[str, Any]:
    """The interviewer's progress after a turn: which theme is current, questions per theme, chunks used."""
    p = dict(progress)
    if out["kind"] == "reply":
        return p
    p["question"] = out.get("question", "")
    asked: dict[str, int] = dict(p.get("asked") or {})
    tid = out.get("theme_id")
    if tid:
        if out["kind"] in ("opening", "question"):
            p["theme_started_s"] = elapsed_s
        asked[tid] = asked.get(tid, 0) + 1
        p["theme"] = next((i for i, t in enumerate(out.get("themes") or []) if t["id"] == tid), p.get("theme", 0))
    p["asked"] = asked
    p["used_chunks"] = sorted({*p.get("used_chunks", []), *out.get("excerpt_ids", [])})
    return p


def build_graph():  # type: ignore[no-untyped-def]
    from langgraph.graph import END, START, StateGraph

    g = StateGraph(State)
    g.add_node("choose", do_choose)
    g.add_node("closing", do_closing)
    g.add_node("retrieve", do_retrieve)
    g.add_node("ask", do_ask)
    g.add_node("guard", do_guard)
    g.add_edge(START, "choose")
    g.add_conditional_edges("choose", after_choose, {"closing": "closing", "retrieve": "retrieve"})
    g.add_edge("closing", END)
    g.add_edge("retrieve", "ask")
    g.add_edge("ask", "guard")
    g.add_edge("guard", END)
    return g.compile()


@lru_cache(maxsize=1)
def graph() -> CompiledStateGraph:
    """Built on the first run, so a service can start without LangGraph."""
    return build_graph()


async def next_turn(inputs: State, retrieve: Retriever | None = None) -> State:
    out: State = await graph().ainvoke(inputs, config={"configurable": {"retrieve": retrieve}})
    out["themes"] = inputs["themes"]
    return out


def model_label() -> str:
    primary, fallback = models_for("interview_next")
    return primary if not fallback else f"{primary} (fallback {fallback})"


def prompt_label() -> str:
    return f"interview_next@{PROMPT_VERSIONS['interview_next']}"
