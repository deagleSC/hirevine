"""The agent tool registry (MCP-ready). Each tool is a typed async function with Pydantic input and
output models, a title, a description and read-only or destructive flags, which map one to one onto
MCP tool definitions. Graphs get tools only through an allowlist.

Every call goes through one wrapper: the input is validated, a tool that names a workspace must name
the caller's, the call runs under a timeout inside a tracing span, and one structured audit line
records the tool, a hash of its input, the workspace, the actor, the outcome and the duration. The
budget check joins the wrapper with the plan service (Phase 3).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from hirevine_core.telemetry import tracer

DEFAULT_TIMEOUT = 10.0
log = logging.getLogger("hirevine.tools")


@dataclass(frozen=True)
class Tool:
    name: str
    title: str
    description: str
    input: type[BaseModel]
    output: type[BaseModel]
    fn: Callable[[Any], Awaitable[BaseModel]]
    read_only: bool = True
    destructive: bool = False

    def mcp_definition(self) -> dict[str, Any]:
        return {
            "name": self.name, "title": self.title, "description": self.description,
            "inputSchema": self.input.model_json_schema(), "outputSchema": self.output.model_json_schema(),
            "annotations": {"readOnlyHint": self.read_only, "destructiveHint": self.destructive},
        }


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def tool(self, *, name: str, title: str, description: str, input: type[BaseModel], output: type[BaseModel],
             read_only: bool = True, destructive: bool = False):
        def wrap(fn: Callable[[Any], Awaitable[BaseModel]]) -> Tool:
            if name in self._tools:
                raise ValueError(f"Tool {name!r} is already registered")
            t = Tool(name, title, description, input, output, fn, read_only, destructive)
            self._tools[name] = t
            return t

        return wrap

    def allow(self, names: Iterable[str]) -> AllowedTools:
        names = list(names)
        missing = [n for n in names if n not in self._tools]
        if missing:
            raise KeyError(f"Unknown tools: {missing}")
        return AllowedTools({n: self._tools[n] for n in names})

    def all(self) -> list[Tool]:
        return list(self._tools.values())


class AllowedTools:
    """The tools one graph may call."""

    def __init__(self, tools: dict[str, Tool]) -> None:
        self.tools = tools

    async def call(self, name: str, args: dict[str, Any] | BaseModel, timeout: float = DEFAULT_TIMEOUT, *,
                   workspace_id: uuid.UUID | None = None, actor_id: uuid.UUID | None = None) -> BaseModel:
        tool = self.tools.get(name)
        if tool is None:
            raise PermissionError(f"Tool {name!r} is not on this graph's allowlist")
        raw = args.model_dump(mode="json") if isinstance(args, BaseModel) else args
        parsed = tool.input.model_validate(raw)
        named = getattr(parsed, "workspace_id", None)
        if workspace_id is not None and named is not None and str(named) != str(workspace_id):
            raise PermissionError(f"Tool {name!r} was called for another workspace")
        digest = hashlib.sha256(json.dumps(raw, sort_keys=True, default=str).encode()).hexdigest()[:16]
        started = time.monotonic()
        outcome = "error"
        with tracer("hirevine.tools").start_as_current_span(
            f"tool {name}", attributes={"hirevine.tool": name, "hirevine.tool.input_hash": digest,
                                        "hirevine.workspace_id": str(workspace_id or named or "")}):
            try:
                result = await asyncio.wait_for(tool.fn(parsed), timeout)
                out = tool.output.model_validate(result.model_dump() if isinstance(result, BaseModel) else result)
                outcome = "ok"
                return out
            finally:
                log.info("tool call", extra={"tool": name, "input_hash": digest, "outcome": outcome,
                                             "actor_id": str(actor_id) if actor_id else None,
                                             "workspace": str(workspace_id or named or ""),
                                             "duration_ms": round((time.monotonic() - started) * 1000)})


registry = ToolRegistry()
