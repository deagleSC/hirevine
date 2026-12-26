"""Chat messages, built when a prompt is written.

LangChain takes about as long to load as the rest of a service. A service must answer its first request after a quiet
spell quickly, and most requests never call a model, so nothing a service loads at startup imports LangChain or
LangGraph (tests/test_startup.py checks this). Prompts use these helpers, and each graph is built on its first run.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from langchain_core.messages import AIMessage, HumanMessage, SystemMessage


def system(text: str) -> SystemMessage:
    from langchain_core.messages import SystemMessage

    return SystemMessage(text)


def human(text: str) -> HumanMessage:
    from langchain_core.messages import HumanMessage

    return HumanMessage(text)


def assistant(text: str) -> AIMessage:
    from langchain_core.messages import AIMessage

    return AIMessage(text)
