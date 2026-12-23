"""The agent's only link to Hirevine: the interview service's agent routes, with the per-session token that came
in the dispatch metadata. No database, no model keys, no other credentials.

Every call is retried once on a network error or a 5xx. If the service still can't be reached, the agent says a
short holding line instead of going silent, and the candidate's words are sent again with their next turn.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import httpx

log = logging.getLogger("hirevine.voice-agent")

SORRY = "Sorry, I lost my connection for a moment. Could you say that again?"
# A turn waits for the interviewer graph (one model call), so it gets longer than an internal call's 2 seconds.
TIMEOUT = httpx.Timeout(20.0, connect=5.0)


@dataclass(frozen=True)
class Reply:
    say: str
    done: bool = False  # the interviewer wrapped up: say it, then leave
    stop: bool = False  # the interview isn't running in voice any more: leave now
    seconds_left: int = 0


@dataclass(frozen=True)
class Dispatch:
    session_id: str
    api_url: str
    token: str

    @classmethod
    def parse(cls, metadata: str) -> Dispatch:
        d = json.loads(metadata or "{}")
        missing = [k for k in ("session_id", "api_url", "token") if not d.get(k)]
        if missing:
            raise ValueError(f"dispatch metadata is missing {', '.join(missing)}")
        return cls(str(d["session_id"]), str(d["api_url"]).rstrip("/"), str(d["token"]))


# Seconds without the candidate speaking before the interviewer mentions it, then before it closes the interview.
SILENCE_S = 30.0
# The page publishes on this topic after it reports the candidate leaving the interview's window.
NOTICES_TOPIC = "hirevine.notices"


class SilenceClock:
    """Times the candidate's silence. It runs only while it's their turn: not while the interviewer speaks or
    waits for the service, nor while the candidate is out of the room. Speaking starts it over."""

    def __init__(self, limit: float = SILENCE_S) -> None:
        self.limit = limit
        self.since: float | None = None
        self.warned = False

    def hold(self) -> None:
        self.since = None

    def listen(self, now: float) -> None:
        if self.since is None:
            self.since = now

    def spoke(self) -> None:
        self.since = None
        self.warned = False

    def due(self, now: float) -> str | None:
        """`silent` once the limit passes, then `inactive` after it passes again. Each is returned once."""
        if self.since is None or now - self.since < self.limit:
            return None
        self.since = None
        if self.warned:
            return "inactive"
        self.warned = True
        return "silent"


class InterviewApi:
    def __init__(self, dispatch: Dispatch, client: httpx.AsyncClient | None = None) -> None:
        self.d = dispatch
        self.client = client or httpx.AsyncClient(timeout=TIMEOUT)
        self.pending = ""  # words not yet delivered because the service couldn't be reached

    @property
    def base(self) -> str:
        return f"{self.d.api_url}/v1/interview/agent/sessions/{self.d.session_id}"

    async def _post(self, path: str, body: dict[str, Any] | None = None) -> Reply | None:
        headers = {"authorization": f"Bearer {self.d.token}"}
        for attempt in range(2):
            try:
                r = await self.client.post(f"{self.base}/{path}", json=body or {}, headers=headers)
                if r.status_code < 500:
                    if r.status_code >= 400:
                        log.warning("interview service refused %s: %s %s", path, r.status_code, r.text[:200])
                        return Reply("", stop=r.status_code in (401, 403, 404))
                    d = r.json()
                    return Reply(d.get("say", ""), bool(d.get("done")), bool(d.get("stop")),
                                 int(d.get("seconds_left", 0)))
            except httpx.TransportError as exc:
                log.warning("interview service unreachable on %s (attempt %d): %s", path, attempt + 1, exc)
        return None

    async def begin(self) -> Reply:
        return await self._post("begin") or Reply("", stop=True)

    async def turn(self, text: str) -> Reply:
        words = " ".join(f"{self.pending} {text}".split())
        if not words:
            return Reply("")
        reply = await self._post("turns", {"text": words[:4000]})
        if reply is None:
            self.pending = words
            return Reply(SORRY)
        self.pending = ""
        return reply

    async def event(self, kind: str, detail: str = "") -> Reply:
        return await self._post("events", {"kind": kind, "detail": detail[:300]}) or Reply("")

    async def aclose(self) -> None:
        await self.client.aclose()
