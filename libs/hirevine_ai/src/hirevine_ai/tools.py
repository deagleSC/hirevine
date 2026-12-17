"""The agent tool registry (MCP-ready). Each tool is a typed async function with Pydantic input and
output models, a title, a description and read-only or destructive flags, which map one to one onto
MCP tool definitions. Graphs get tools only through an allowlist.

Phase 0 ships the registry and its contract; tools arrive with the graphs that use them. The wrapper
around each call (audit event, budget check, Langfuse span) grows with hirevine_ai in Phase 1.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

DEFAULT_TIMEOUT = 10.0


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

    async def call(self, name: str, args: dict[str, Any], timeout: float = DEFAULT_TIMEOUT) -> BaseModel:
        tool = self.tools.get(name)
        if tool is None:
            raise PermissionError(f"Tool {name!r} is not on this graph's allowlist")
        parsed = tool.input.model_validate(args)
        result = await asyncio.wait_for(tool.fn(parsed), timeout)
        return tool.output.model_validate(result.model_dump() if isinstance(result, BaseModel) else result)


registry = ToolRegistry()
