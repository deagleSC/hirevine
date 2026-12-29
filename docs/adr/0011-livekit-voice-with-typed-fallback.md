# ADR 0011: Voice interviews run on LiveKit as a speech bridge; typing is a full alternative

Status: accepted (December 2026). Supersedes v1's ADR 0009, which recorded one spoken answer at a time.

**Amended Dec 23, 2026:** after the first live interviews, candidates no longer choose typing or switch to it. Typing
stays in the service for servers without LiveKit keys. An alternative for people who can't use voice will be designed
as its own feature. The rest of this decision stands.

## Decision

The AI interview is a live conversation on LiveKit Cloud, with typing as a first-class alternative rather than a
dev-only mode. The interview service owns the interview: the plan, the `interviewer` graph that picks every
question, the transcript, the clock and scoring. The voice agent (`services/voice-agent`, LiveKit Agents) is a thin
bridge: LiveKit Inference speech to text, Silero voice activity and turn detection, and text to speech. For each
finished turn it posts the candidate's words to `POST /v1/interview/agent/sessions/{id}/turns` and speaks the reply.

The candidate's start call returns a LiveKit join token whose room configuration dispatches the agent with the
session id, the service's public address and an HS256 token scoped to that session and its deadline. The agent
calls public routes with that token (hidden from the OpenAPI document), because on LiveKit Cloud it is outside our
network and can't reach `/internal`. No audio is recorded or stored: there is no egress, and only text reaches the
interview service.

A candidate can choose typing before the start, or switch from voice to typing at any time; both modes use the same
graph, the same transcript and the same scoring. Without a LiveKit project, interviews are typed only.

## Why

The roadmap rates voice the riskiest node (mobile networks, accents, the free plan's 5 concurrent sessions). Putting
the interview logic in the agent, as the engineering design first drew it, would have meant two interviewers
(voice and typed) that drift apart, and logic that can only be tested with a LiveKit room. With the agent as a
bridge, everything but speech is covered by the interview service's unit tests and the typed e2e journey, and a
voice failure leaves the candidate a working path instead of a dead end.

## Consequences

- One extra HTTP hop per turn (agent to gateway to interview), about 50 ms, small next to the model call.
- The agent token is a bearer credential for one session until its deadline; it is only in the dispatch metadata,
  which only the agent sees.
- Rejoin is allowed until the end; the room survives a drop for two minutes, and a new agent picks up from the
  transcript after that.
- Real-device checks (Android over 4G, mobile Safari) can't run in CI and are listed in the Phase 6 doc.
- v1's per-question recording and Whisper transcription is retired; its "no audio kept" rule stands.
