"""Voice interviews on LiveKit: the candidate's join token, and the per-session token the voice agent uses.

The join token carries the room's configuration, including an explicit dispatch of the voice agent
(`LIVEKIT_AGENT_NAME`) with the session's id, this service's public address and an agent token as metadata. So
joining the room is all it takes: LiveKit creates the room and dispatches the agent, and this service makes no
call to LiveKit at all. A rejoin gets a fresh token for the same room; if the room already closed, the new join
creates it again and a new agent picks the interview up from the transcript.

The agent token is scoped to one session and expires shortly after the interview's end: the agent runs on
LiveKit Cloud and holds no other credential of ours.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from livekit import api

from hirevine_core.errors import Problem

from app.config import Settings

AGENT_AUDIENCE = "hirevine-interview-agent"
# Seconds LiveKit keeps the room after the candidate leaves, so a dropped connection can rejoin the same agent.
DEPARTURE_TIMEOUT_S = 120


def room_name(session_id: uuid.UUID) -> str:
    return f"interview-{session_id}"


def _secret(settings: Settings) -> str:
    if settings.agent_token_secret:
        return settings.agent_token_secret
    if not settings.service_signing_key:
        raise RuntimeError("Set INTERVIEW_AGENT_TOKEN_SECRET or SERVICE_SIGNING_KEY for voice interviews")
    return hashlib.sha256(b"interview-agent:" + settings.service_signing_key.encode()).hexdigest()


def agent_token(settings: Settings, session_id: uuid.UUID, ends_at: datetime) -> str:
    now = datetime.now(UTC)
    return jwt.encode({"sub": str(session_id), "aud": AGENT_AUDIENCE, "iat": int(now.timestamp()),
                       "exp": int((ends_at + timedelta(minutes=10)).timestamp())}, _secret(settings), algorithm="HS256")


def verify_agent_token(settings: Settings, token: str, session_id: uuid.UUID) -> None:
    try:
        claims = jwt.decode(token, _secret(settings), algorithms=["HS256"], audience=AGENT_AUDIENCE,
                            options={"require": ["exp", "sub"]})
    except jwt.PyJWTError as exc:
        raise Problem(401, "unauthenticated", "This agent token is not valid") from exc
    if claims["sub"] != str(session_id):
        raise Problem(403, "forbidden", "This agent token is for another interview")


def join(settings: Settings, s: dict[str, Any]) -> dict[str, Any]:
    """The candidate's connection details: LiveKit URL, a join token for the session's room, and when it expires."""
    if not settings.voice_enabled:
        raise Problem(409, "voice_unavailable", "Voice interviews are currently unavailable. You can type instead.")
    expires = s["ends_at"] + timedelta(minutes=5)
    metadata = json.dumps({"session_id": str(s["id"]), "api_url": settings.agent_api_url.rstrip("/"),
                           "token": agent_token(settings, s["id"], s["ends_at"])})
    room = s["room_name"] or room_name(s["id"])
    token = (api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
             .with_identity(f"candidate-{str(s['id'])[:8]}")
             .with_name("Candidate")
             .with_ttl(max(timedelta(minutes=1), expires - datetime.now(UTC)))
             .with_grants(api.VideoGrants(room_join=True, room=room, can_publish=True, can_subscribe=True,
                                          can_publish_data=True))
             .with_room_config(api.RoomConfiguration(
                 name=room, empty_timeout=DEPARTURE_TIMEOUT_S, departure_timeout=DEPARTURE_TIMEOUT_S,
                 max_participants=2,
                 agents=[api.RoomAgentDispatch(agent_name=settings.livekit_agent_name, metadata=metadata)])))
    return {"url": settings.livekit_url, "token": token.to_jwt(), "room": room, "expires_at": expires}
