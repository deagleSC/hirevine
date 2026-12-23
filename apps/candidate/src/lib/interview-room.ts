import { ConnectionState, Room, RoomEvent, Track, type Participant, type RemoteTrack } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";

import type { InterviewerState } from "@hirevine/ui/blocks/interview-call";

/** The page publishes on this topic after telling the server the candidate left the window, so the voice agent
 *  says the warning straight away (services/voice-agent/bridge.py). */
const NOTICES_TOPIC = "hirevine.notices";

/** The voice room: joins LiveKit with the token from Start, plays the interviewer, sends the microphone, and
 *  says who is speaking. The transcript comes from the server, so it is the same one the hiring team reads. */
export function useVoiceRoom(
  join: { url: string; token: string } | null,
  on: { left: () => void; interviewerLeft: () => void },
) {
  const [state, setState] = useState<InterviewerState>("connecting");
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [ready, setReady] = useState(false);
  const room = useRef<Room | null>(null);
  const handlers = useRef(on);
  handlers.current = on;
  const url = join?.url;
  const token = join?.token;

  useEffect(() => {
    if (!url || !token) return;
    const r = new Room({ adaptiveStream: false, dynacast: false });
    room.current = r;
    let live = true;
    setState("connecting");
    setMuted(false);
    const audio: HTMLMediaElement[] = [];
    const agentState = (p: Participant) => {
      if (p.isLocal) return;
      const v = p.attributes["lk.agent.state"];
      if (v === "listening" || v === "thinking" || v === "speaking") setState(v);
      setThinking(p.attributes["hirevine.thinking"] === "1");
    };
    r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        const el = track.attach();
        el.dataset.interviewer = "true";
        document.body.appendChild(el);
        audio.push(el);
      }
    })
      .on(RoomEvent.ParticipantConnected, (p) => {
        setState("listening");
        agentState(p);
      })
      .on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => agentState(p))
      .on(RoomEvent.ParticipantDisconnected, () => {
        setState("waiting");
        setThinking(false);
        handlers.current.interviewerLeft();
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => setSpeaking(speakers.some((p) => p.isLocal)))
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsTap(!r.canPlaybackAudio))
      .on(RoomEvent.Disconnected, () => {
        setState("disconnected");
        handlers.current.left();
      });
    void (async () => {
      try {
        await r.connect(url, token);
        if (!live) return;
        setState(r.remoteParticipants.size ? "listening" : "waiting");
        r.remoteParticipants.forEach(agentState);
        await r.localParticipant.setMicrophoneEnabled(true);
        if (!live) return;
        setNeedsTap(!r.canPlaybackAudio);
        setReady(true);
      } catch {
        if (!live) return;
        r.removeAllListeners();
        if (r.state !== ConnectionState.Disconnected) await r.disconnect();
        setState("disconnected");
        handlers.current.left();
      }
    })();
    return () => {
      live = false;
      r.removeAllListeners();
      void r.disconnect();
      audio.forEach((el) => el.remove());
      room.current = null;
      setReady(false);
      setSpeaking(false);
      setThinking(false);
    };
  }, [url, token]);

  const toggleMute = useCallback(async () => {
    await room.current?.localParticipant.setMicrophoneEnabled(muted);
    setMuted(!muted);
  }, [muted]);
  const startAudio = useCallback(async () => {
    await room.current?.startAudio();
    setNeedsTap(false);
  }, []);
  /** Tell the interviewer there's something waiting to be said. If it can't be reached, it says it with its next reply. */
  const notify = useCallback(async () => {
    await room.current?.localParticipant
      .publishData(new TextEncoder().encode("{}"), { reliable: true, topic: NOTICES_TOPIC })
      .catch(() => undefined);
  }, []);
  return {
    state: thinking && state === "listening" ? ("thinking" as const) : state,
    speaking: speaking && !muted,
    muted,
    needsTap,
    /** In the room with the microphone on: any permission prompt is over. */
    ready,
    toggleMute,
    startAudio,
    notify,
  };
}
