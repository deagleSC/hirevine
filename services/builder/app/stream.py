"""The AI SDK UI message stream (protocol v1) over server-sent events, which `useChat` reads.

Each chunk is one `data: <json>` event; the stream ends with `data: [DONE]`. Text arrives as
text-start / text-delta / text-end; Hirevine's own parts are `data-*` chunks (a `data-step` per graph
step, then `data-listing` or `data-proposal`). Data chunks with the same id replace each other, so a
step goes from running to done in place.
"""

from __future__ import annotations

import json
from typing import Any

HEADERS = {
    "x-vercel-ai-ui-message-stream": "v1",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no",
}


def sse(chunk: dict[str, Any] | str) -> str:
    body = chunk if isinstance(chunk, str) else json.dumps(chunk, separators=(",", ":"), default=str)
    return f"data: {body}\n\n"


def start(message_id: str) -> str:
    return sse({"type": "start", "messageId": message_id}) + sse({"type": "start-step"})


def data(name: str, part_id: str, value: dict[str, Any]) -> str:
    return sse({"type": f"data-{name}", "id": part_id, "data": value})


def text(part_id: str, value: str, chunk_words: int = 6) -> str:
    """The whole reply as a few deltas, so the client renders it the same way as a streamed one."""
    words = value.split(" ")
    deltas = [" ".join(words[i:i + chunk_words]) + (" " if i + chunk_words < len(words) else "")
              for i in range(0, len(words), chunk_words)]
    out = sse({"type": "text-start", "id": part_id})
    out += "".join(sse({"type": "text-delta", "id": part_id, "delta": d}) for d in deltas)
    return out + sse({"type": "text-end", "id": part_id})


def error(message: str) -> str:
    return sse({"type": "error", "errorText": message})


def finish() -> str:
    return sse({"type": "finish-step"}) + sse({"type": "finish"}) + sse("[DONE]")
