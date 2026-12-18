"""Hirevine's voice interviewer on LiveKit Agents.

The interview service decides what is asked (its `interviewer` LangGraph graph, shared with typed interviews) and
keeps the transcript. This worker is the voice around it: LiveKit's built-in speech to text hears the candidate,
turn detection decides when they've finished, the words go to the interview service, and the reply is spoken
with LiveKit's built-in text to speech. No audio is recorded or stored: there is no egress and no recording here.

Dispatch is explicit: the candidate's join token names this agent (AGENT_NAME) and carries the session id, the
service's address and a per-session token as metadata (services/interview/app/domain/voice.py).

    uv run python agent.py dev        # local, against your LiveKit Cloud project
    lk agent create / lk agent deploy # LiveKit Cloud agent hosting (see README.md)
"""

from __future__ import annotations

import asyncio
import logging
import os

from bridge import Dispatch, InterviewApi, Reply
from livekit import rtc
from livekit.agents import Agent, AgentServer, AgentSession, JobContext, JobProcess, StopResponse, cli, llm
from livekit.plugins import silero

log = logging.getLogger("hirevine.voice-agent")

AGENT_NAME = os.environ.get("HIREVINE_AGENT_NAME", "hirevine-interviewer")
# LiveKit Inference models ("provider/model:language"). Multilingual Deepgram copes with Indian English and
# Hindi-English code switching; change either without touching code.
STT_MODEL = os.environ.get("VOICE_STT_MODEL", "deepgram/nova-3:multi")
TTS_MODEL = os.environ.get("VOICE_TTS_MODEL", "cartesia/sonic-3")


class Interviewer(Agent):
    """Speaks what the interview service says. It has no LLM of its own: every reply comes from the service."""

    def __init__(self, api: InterviewApi, ctx: JobContext) -> None:
        super().__init__(instructions="Questions come from Hirevine's interview service.")
        self.api = api
        self.ctx = ctx
        self.finishing = False

    async def on_user_turn_completed(self, turn_ctx: llm.ChatContext, new_message: llm.ChatMessage) -> None:
        if self.finishing:
            raise StopResponse()
        reply = await self.api.turn(new_message.text_content or "")
        self.speak(reply)
        raise StopResponse()  # the reply was spoken above; no LLM turn

    def speak(self, reply: Reply) -> None:
        handle = None
        if reply.say:
            handle = self.session.say(reply.say, allow_interruptions=not reply.done)
        if reply.done or reply.stop:
            self.finishing = True
            asyncio.create_task(self.leave(handle))

    async def leave(self, handle) -> None:  # type: ignore[no-untyped-def]
        if handle is not None:
            await handle.wait_for_playout()
        await asyncio.sleep(1.0)
        await self.api.aclose()
        self.ctx.shutdown("interview finished")


def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


server = AgentServer()
server.setup_fnc = prewarm


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: JobContext) -> None:
    try:
        dispatch = Dispatch.parse(ctx.job.metadata)
    except ValueError:
        log.exception("dispatched without interview metadata; leaving")
        return
    api = InterviewApi(dispatch)
    await ctx.connect()
    first = await api.begin()
    if first.stop or not first.say:
        log.info("interview %s isn't running in voice; leaving", dispatch.session_id)
        await api.aclose()
        ctx.shutdown("not running")
        return

    session = AgentSession(stt=STT_MODEL, tts=TTS_MODEL, vad=ctx.proc.userdata["vad"],
                           turn_handling={"endpointing": {"min_delay": 0.8, "max_delay": 4.0}},
                           user_away_timeout=None)
    agent = Interviewer(api, ctx)
    await session.start(agent=agent, room=ctx.room)
    agent.speak(first)

    def on_left(p: rtc.RemoteParticipant) -> None:
        if p.kind != rtc.ParticipantKind.PARTICIPANT_KIND_AGENT:
            asyncio.create_task(api.event("candidate_left"))

    async def joined() -> None:
        reply = await api.event("candidate_joined")
        if reply.stop or (reply.say and not agent.finishing):
            agent.speak(reply)

    def on_joined(p: rtc.RemoteParticipant) -> None:
        if p.kind != rtc.ParticipantKind.PARTICIPANT_KIND_AGENT:
            asyncio.create_task(joined())

    ctx.room.on("participant_disconnected", on_left)
    ctx.room.on("participant_connected", on_joined)


if __name__ == "__main__":
    cli.run_app(server)
