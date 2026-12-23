# Voice agent (LiveKit Agents)

The voice side of the AI interview. The interview service (`services/interview`) decides every question and keeps
the transcript; this worker only hears the candidate (LiveKit's built-in speech to text, Silero voice activity
detection and turn detection), posts each finished turn to the interview service, and speaks the reply (built-in
text to speech). No audio is recorded or stored.

It is not part of the uv workspace: it has its own dependencies and lock file, and never touches the database.

## How a voice interview connects

1. The candidate passes the device check and presses **Start interview**. The interview service returns a LiveKit
   join token whose room configuration dispatches this agent (`hirevine-interviewer`) with the session id, the
   service's public address and a token scoped to that session.
2. The candidate's browser joins the room; LiveKit creates it and dispatches the agent.
3. The agent calls `POST /v1/interview/agent/sessions/{id}/begin` and speaks the opening, then, for every finished
   turn, `POST .../turns` and speaks the reply. When the reply says `done` it says the closing and leaves; `stop`
   (the interview ended or timed out) makes it leave at once.
4. If the candidate drops, LiveKit keeps the room for two minutes. Rejoining gets a fresh token for the same room
   and the agent repeats the last question. After two minutes the room closes, and a rejoin starts a new agent
   that picks up from the transcript.
5. The agent times the candidate's silence: after 30 seconds it reports `silent` and says what the service answers,
   and after 30 more `inactive`, which closes the interview. When the candidate leaves the window, the page tells the
   service and then the agent (data topic `hirevine.notices`), which asks the service for the warning to say.

## Run it locally

You need a LiveKit Cloud project (the free Build plan is enough: 5 concurrent sessions, 1,000 agent minutes).

```bash
# In the repo's .env (the interview service reads them too):
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=API...
LIVEKIT_API_SECRET=...

cd services/voice-agent
uv sync
uv run python agent.py download-files   # Silero and the turn detector, once
uv run --env-file ../../.env python agent.py dev
```

The local agent reaches the interview service through `INTERVIEW_AGENT_API_URL` (default
`http://localhost:8080`, the local gateway), which the service puts in the dispatch metadata.

## Deploy to LiveKit Cloud

```bash
lk cloud auth
cd services/voice-agent
lk agent create        # first time: builds this Dockerfile and registers the agent
lk agent deploy        # later versions
```

Set `INTERVIEW_AGENT_API_URL` on the interview service to the public gateway URL (for example the preview
gateway), because the hosted agent can't reach `localhost`.

| Variable | Default | What it does |
| --- | --- | --- |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | none | The LiveKit project (set by LiveKit Cloud when hosted) |
| `HIREVINE_AGENT_NAME` | `hirevine-interviewer` | Must match `INTERVIEW_LIVEKIT_AGENT_NAME` on the interview service |
| `VOICE_STT_MODEL` | `deepgram/nova-3:multi` | LiveKit Inference speech to text; `deepgram/nova-3:en-IN` is the Indian English alternative |
| `VOICE_TTS_MODEL` | `cartesia/sonic-3` | LiveKit Inference text to speech |

## Tests

`uv run pytest` covers the bridge to the interview service (token, retries, holding line, leave on refusal) and the silence clock. The
interview logic itself is tested in `services/interview`. A real call needs a phone and a LiveKit project: see the
Phase 6 testing guide.
