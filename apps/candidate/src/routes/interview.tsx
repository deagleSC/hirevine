import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bot,
  CircleCheck,
  CircleX,
  Keyboard,
  LogOut,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  UserRound,
  Volume2,
  Wifi,
} from "lucide-react";
import { ConnectionState, Room, RoomEvent, Track, type Participant, type RemoteTrack } from "livekit-client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { AssessmentTimer } from "@hirevine/ui/blocks/assessment";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Progress } from "@hirevine/ui/components/progress";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";
import { cn } from "@hirevine/ui/lib/utils";
import { ApiError, errorMessage } from "@hirevine/web-core";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { browserName, browserSupportsVoice, measureRoundTrip, playChime, useMicLevel, type DeviceReport } from "../lib/device-check";
import { dateTime } from "../lib/format";
import { isProblem, unwrap } from "../lib/http";
import { CandidateShell } from "./shell";

type Session = components["schemas"]["InterviewSession"];
type Mode = "voice" | "typed";

/** The server's clock minus this device's, so the timer agrees with the server whatever the device's clock says. */
function useSecondsLeft(s: Session | undefined) {
  const offset = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (s) offset.current = new Date(s.server_now).getTime() - Date.now();
  }, [s]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return s?.ends_at ? Math.max(0, (new Date(s.ends_at).getTime() - (now + offset.current)) / 1000) : null;
}

function Check({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {ok === null ? (
        <span className="mt-0.5 size-4 shrink-0 rounded-full border" aria-hidden />
      ) : ok ? (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" aria-hidden />
      ) : (
        <CircleX className="mt-0.5 size-4 shrink-0 text-danger-foreground" aria-hidden />
      )}
      <span className="flex-1">{children}</span>
    </li>
  );
}

/** Before the start: the browser, the microphone (permission and a live level), the speakers (a chime the
 *  candidate confirms) and the round trip to Hirevine. Voice needs a working microphone; typing needs nothing. */
function DeviceCheck({ s, onReport }: { s: Session; onReport: (r: DeviceReport) => void }) {
  const supported = browserSupportsVoice();
  const mic = useMicLevel();
  const [speaker, setSpeaker] = useState<DeviceReport["speaker"]>("skipped");
  const [chiming, setChiming] = useState(false);
  const [rtt, setRtt] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void measureRoundTrip(() =>
      unwrap(api.GET("/v1/interview/sessions/by-application/{application_id}", { params: { path: { application_id: s.application_id } } })),
    ).then((ms) => live && setRtt(ms));
    return () => {
      live = false;
    };
  }, [s.application_id]);

  const micReport: DeviceReport["mic"] =
    mic.state === "blocked" ? "blocked" : mic.state === "missing" ? "missing" : mic.state === "listening" ? (mic.heard ? "ok" : "quiet") : "skipped";
  useEffect(() => {
    onReport({
      mic: micReport,
      speaker,
      network_ms: rtt ?? null,
      browser: browserName(),
      voice_ok: supported && s.voice_available && micReport === "ok",
    });
  }, [micReport, speaker, rtt, supported, s.voice_available, onReport]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Check your microphone and speakers</CardTitle>
        <CardDescription>For a voice interview. If anything here doesn't work, you can type your answers instead.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-4" aria-label="Device check">
          <Check ok={supported}>
            <span className="font-medium">Browser</span>
            <span className="block text-muted-foreground">
              {supported ? `${browserName()} supports voice.` : "This browser can't do a voice interview. Use a recent Chrome, Edge, Firefox or Safari, or type instead."}
            </span>
          </Check>
          <Check ok={mic.state === "listening" ? mic.heard : mic.state === "blocked" || mic.state === "missing" ? false : null}>
            <span className="font-medium">Microphone</span>
            <span className="block text-muted-foreground">
              {mic.state === "idle" || mic.state === "asking"
                ? "Allow the microphone when your browser asks, then say a few words."
                : mic.state === "blocked"
                  ? "The microphone is blocked. Allow it in your browser's site settings and try again."
                  : mic.state === "missing"
                    ? "No microphone was found. Plug one in, or type instead."
                    : mic.heard
                      ? "We can hear you."
                      : "Say a few words at your normal volume."}
            </span>
            {mic.state === "listening" ? (
              <Progress value={Math.round(mic.level * 100)} className="mt-2 h-2 max-w-xs" aria-label="Microphone level" />
            ) : null}
            {mic.state !== "listening" && supported ? (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => void mic.start()} disabled={mic.state === "asking"}>
                {mic.state === "asking" ? <Spinner /> : <Mic aria-hidden />} {mic.state === "idle" || mic.state === "asking" ? "Test my microphone" : "Try again"}
              </Button>
            ) : null}
          </Check>
          <Check ok={speaker === "ok" ? true : speaker === "not_heard" ? false : null}>
            <span className="font-medium">Speakers or headphones</span>
            <span className="block text-muted-foreground">
              {speaker === "ok"
                ? "You can hear the interviewer."
                : speaker === "not_heard"
                  ? "Turn the volume up or connect headphones, then play the chime again."
                  : "Play a short chime. Headphones work best and stop the interviewer hearing itself."}
            </span>
            {supported ? (
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={chiming}
                  onClick={async () => {
                    setChiming(true);
                    await playChime().catch(() => undefined);
                    setChiming(false);
                    setSpeaker((v) => (v === "ok" ? v : "skipped"));
                  }}
                >
                  <Volume2 aria-hidden /> Play the chime
                </Button>
                <span className="text-sm">Did you hear it?</span>
                <Button variant={speaker === "ok" ? "default" : "ghost"} size="sm" onClick={() => setSpeaker("ok")} aria-pressed={speaker === "ok"}>
                  Yes
                </Button>
                <Button variant={speaker === "not_heard" ? "default" : "ghost"} size="sm" onClick={() => setSpeaker("not_heard")} aria-pressed={speaker === "not_heard"}>
                  No
                </Button>
              </span>
            ) : null}
          </Check>
          <Check ok={rtt === undefined ? null : rtt !== null && rtt < 800}>
            <span className="font-medium">Connection</span>
            <span className="block text-muted-foreground">
              {rtt === undefined ? (
                "Checking…"
              ) : rtt === null ? (
                "We couldn't reach Hirevine. Check your connection."
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Wifi className="size-3.5" aria-hidden /> {rtt} ms round trip.
                  {rtt >= 800 ? " That's slow for voice: the interviewer may lag. Typing works on any connection." : " Good for voice."}
                </span>
              )}
            </span>
          </Check>
        </ul>
        {!s.voice_available ? (
          <div className="mt-4">
            <Note tone="info" title="Voice isn't available right now">
              You can do the whole interview by typing. It's scored the same way.
            </Note>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Intro({ s, onStart, starting }: { s: Session; onStart: (mode: Mode, report: DeviceReport | null) => void; starting: boolean }) {
  const [report, setReport] = useState<DeviceReport | null>(null);
  const [confirm, setConfirm] = useState<Mode | null>(null);
  const voiceOk = !!report?.voice_ok;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>How it works</CardTitle>
          <CardDescription>
            {s.duration_minutes} minutes, about {s.themes} topics.
            {s.window_closes_at ? ` Start by ${dateTime(s.window_closes_at)}.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
            <li>An AI interviewer asks about your experience and follows up on what you say. It may ask about things on your resume.</li>
            <li>Answer by voice or by typing. You can switch from voice to typing at any time; it's scored the same way.</li>
            <li>The clock starts when you press Start and doesn't pause. If you lose your connection, come back to this page to carry on.</li>
            <li>No audio is kept. The hiring team sees a written transcript and how the AI scored each topic, with quotes from your answers.</li>
            <li>The AI never asks about age, family, health, religion or other personal matters, and you don't need to share them.</li>
          </ul>
        </CardContent>
      </Card>
      <DeviceCheck s={s} onReport={setReport} />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" disabled={!voiceOk || starting} onClick={() => setConfirm("voice")}>
          <Mic aria-hidden /> Start by voice
        </Button>
        <Button size="lg" variant={voiceOk ? "outline" : "default"} disabled={starting} onClick={() => setConfirm("typed")}>
          <Keyboard aria-hidden /> Type instead
        </Button>
        {!voiceOk && s.voice_available ? <span className="text-sm text-muted-foreground">Voice starts once the microphone check passes.</span> : null}
      </div>
      <Dialog open={!!confirm && !starting} onOpenChange={(o) => (o ? null : setConfirm(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start the interview?</DialogTitle>
            <DialogDescription>
              The {s.duration_minutes}-minute clock starts now and doesn't pause.
              {confirm === "voice" ? " The interviewer joins in a few seconds and speaks first." : " The first question appears straight away."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Not yet</Button>
            </DialogClose>
            <Button onClick={() => confirm && onStart(confirm, report)}>
              <Play aria-hidden /> Start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Transcript({ s }: { s: Session }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [s.transcript.length]);
  return (
    <ol className="flex flex-col gap-4" aria-label="Interview so far" aria-live="polite">
      {s.transcript.map((t) => (
        <li key={t.ordinal} className={cn("flex gap-2.5", t.speaker === "candidate" && "flex-row-reverse")}>
          <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full", t.speaker === "interviewer" ? "bg-violet text-violet-foreground" : "bg-muted")}>
            {t.speaker === "interviewer" ? <Bot className="size-4" aria-label="Interviewer" /> : <UserRound className="size-4" aria-label="You" />}
          </span>
          <p
            className={cn(
              "max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap",
              t.speaker === "interviewer" ? "bg-card ring-1 ring-border" : "bg-primary text-primary-foreground",
            )}
          >
            {t.text}
          </p>
        </li>
      ))}
      <li ref={end} aria-hidden className="h-0" />
    </ol>
  );
}

function TypedAnswer({ s, onNext, onStale }: { s: Session; onNext: (s: Session) => void; onStale: () => void }) {
  const uid = useId();
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/interview/sessions/{session_id}/answers", { params: { path: { session_id: s.id } }, body: { question: s.current_question!, text } })),
    onSuccess: (next) => {
      setText("");
      onNext(next);
    },
    onError: (err) => {
      if (isProblem(err, "stale_question") || isProblem(err, "time_up") || isProblem(err, "not_in_progress")) onStale();
    },
  });
  if (!s.current_question) return null;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() && !send.isPending) send.mutate();
      }}
    >
      {send.error && !isProblem(send.error, "stale_question") ? <Note tone="danger" title="That wasn't sent">{errorMessage(send.error)}</Note> : null}
      <Field>
        <FieldLabel htmlFor={`${uid}-answer`} className="sr-only">
          Your answer
        </FieldLabel>
        <Textarea
          id={`${uid}-answer`}
          rows={4}
          maxLength={4000}
          placeholder="Type your answer"
          value={text}
          disabled={send.isPending}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (text.trim() && !send.isPending) send.mutate();
            }
          }}
        />
        <FieldDescription>Answer as you would out loud: a few sentences, with a real example where you can. Ctrl+Enter sends.</FieldDescription>
      </Field>
      <div>
        <Button type="submit" disabled={!text.trim() || send.isPending}>
          {send.isPending ? <Spinner /> : <Send aria-hidden />} {send.isPending ? "The interviewer is thinking" : "Send answer"}
        </Button>
      </div>
    </form>
  );
}

type AgentState = "connecting" | "waiting" | "listening" | "thinking" | "speaking" | "disconnected";

const AGENT_WORDS: Record<AgentState, string> = {
  connecting: "Connecting…",
  waiting: "Waiting for the interviewer to join…",
  listening: "Listening",
  thinking: "Thinking…",
  speaking: "Speaking",
  disconnected: "Disconnected",
};

/** The voice room: joins LiveKit with the token from Start, plays the interviewer, sends the microphone, and
 *  shows what the interviewer is doing. The transcript comes from the server, so it is the same one the hiring
 *  team reads. */
function VoiceRoom({ join, onLeft }: { join: NonNullable<Session["voice"]>; onLeft: (why: string) => void }) {
  const [state, setState] = useState<AgentState>("connecting");
  const [muted, setMuted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const room = useRef<Room | null>(null);
  const left = useRef(onLeft);
  left.current = onLeft;

  useEffect(() => {
    const r = new Room({ adaptiveStream: false, dynacast: false });
    room.current = r;
    const audio: HTMLMediaElement[] = [];
    const agentState = (p: Participant) => {
      const v = p.attributes["lk.agent.state"];
      if (v === "listening" || v === "thinking" || v === "speaking") setState(v);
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
        agentState(p);
        setState((s) => (s === "waiting" || s === "connecting" ? "listening" : s));
      })
      .on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => agentState(p))
      .on(RoomEvent.ParticipantDisconnected, () => setState("waiting"))
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsTap(!r.canPlaybackAudio))
      .on(RoomEvent.Disconnected, (reason) => {
        setState("disconnected");
        left.current(String(reason ?? ""));
      });
    void (async () => {
      try {
        await r.connect(join.url, join.token);
        setState(r.remoteParticipants.size ? "listening" : "waiting");
        await r.localParticipant.setMicrophoneEnabled(true);
        setNeedsTap(!r.canPlaybackAudio);
      } catch {
        if (r.state !== ConnectionState.Disconnected) await r.disconnect();
        setState("disconnected");
        left.current("connect_failed");
      }
    })();
    return () => {
      r.removeAllListeners();
      void r.disconnect();
      audio.forEach((el) => el.remove());
    };
  }, [join.url, join.token]);

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border bg-card p-6 text-center">
      <span
        className={cn(
          "grid size-20 place-items-center rounded-full bg-violet text-violet-foreground transition-transform",
          state === "speaking" && "scale-110 animate-pulse",
        )}
        aria-hidden
      >
        <Bot className="size-9" />
      </span>
      <p className="font-medium" role="status">
        {AGENT_WORDS[state]}
      </p>
      {needsTap ? (
        <Button onClick={() => void room.current?.startAudio().then(() => setNeedsTap(false))}>
          <Volume2 aria-hidden /> Tap to hear the interviewer
        </Button>
      ) : null}
      <Button
        variant="outline"
        aria-pressed={muted}
        onClick={async () => {
          await room.current?.localParticipant.setMicrophoneEnabled(muted);
          setMuted(!muted);
        }}
      >
        {muted ? <MicOff aria-hidden /> : <Mic aria-hidden />} {muted ? "Unmute" : "Mute"}
      </Button>
      <p className="text-xs text-muted-foreground">Speak when the interviewer stops. Pause for a moment when you've finished your answer.</p>
    </div>
  );
}

function Running({ s, applicationId, onChange }: { s: Session; applicationId: string; onChange: (s: Session) => void }) {
  const queryClient = useQueryClient();
  const secondsLeft = useSecondsLeft(s);
  const [ending, setEnding] = useState(false);
  const [voice, setVoice] = useState<Session["voice"]>(s.voice ?? null);
  const [dropped, setDropped] = useState(false);
  const refetch = () => void queryClient.invalidateQueries({ queryKey: ["interview", applicationId] });
  const start = useMutation({
    mutationFn: (mode: Mode) => unwrap(api.POST("/v1/interview/sessions/{session_id}/start", { params: { path: { session_id: s.id } }, body: { mode } })),
    onSuccess: (next) => {
      setVoice(next.voice ?? null);
      setDropped(false);
      onChange(next);
    },
  });
  const end = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/interview/sessions/{session_id}/end", { params: { path: { session_id: s.id } } })),
    onSuccess: (next) => {
      setEnding(false);
      setVoice(null);
      onChange(next);
    },
  });
  // Time's up: the server hands it in; look again so the page shows that.
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft <= 0) {
      const id = setTimeout(refetch, (s.grace_seconds + 2) * 1000);
      return () => clearTimeout(id);
    }
  }, [secondsLeft !== null && secondsLeft <= 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const inVoice = s.mode === "voice";
  return (
    <div className="flex flex-col gap-5">
      <div className="sticky top-0 z-10 -mx-2 flex flex-wrap items-center gap-3 bg-background/95 px-2 py-2 backdrop-blur">
        {secondsLeft !== null ? <AssessmentTimer secondsLeft={secondsLeft} /> : null}
        <Badge variant="outline">
          {inVoice ? <Mic aria-hidden /> : <Keyboard aria-hidden />} {inVoice ? "Voice" : "Typing"}
        </Badge>
        <span className="flex-1" />
        {inVoice ? (
          <Button variant="ghost" size="sm" disabled={start.isPending} onClick={() => start.mutate("typed")}>
            <Keyboard aria-hidden /> Switch to typing
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={() => setEnding(true)}>
          <LogOut aria-hidden /> End interview
        </Button>
      </div>
      {start.error ? <Note tone="danger" title="That didn't work">{errorMessage(start.error)}</Note> : null}
      {inVoice ? (
        voice && !dropped ? (
          <VoiceRoom join={voice} onLeft={() => setDropped(true)} />
        ) : (
          <Note tone="warning" title={dropped ? "You're disconnected" : "You're not in the room"}>
            <span className="flex flex-col items-start gap-2">
              <span>The clock is still running. Rejoin to carry on where you left off, or switch to typing.</span>
              <Button size="sm" disabled={start.isPending} onClick={() => start.mutate("voice")}>
                {start.isPending ? <Spinner /> : <RotateCcw aria-hidden />} Rejoin by voice
              </Button>
            </span>
          </Note>
        )
      ) : null}
      <Transcript s={s} />
      {!inVoice ? <TypedAnswer s={s} onNext={onChange} onStale={refetch} /> : null}
      <Dialog open={ending} onOpenChange={setEnding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End the interview now?</DialogTitle>
            <DialogDescription>Your answers so far are handed in and scored. You can't come back to it.</DialogDescription>
          </DialogHeader>
          {end.error ? <Note tone="danger" title={errorMessage(end.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Keep going</Button>
            </DialogClose>
            <Button variant="destructive" disabled={end.isPending} onClick={() => end.mutate()}>
              {end.isPending ? <Spinner /> : <LogOut aria-hidden />} End and hand in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const ENDED: Record<string, string> = {
  completed: "The interviewer finished its questions.",
  ended_early: "You ended the interview.",
  time_up: "Time ran out, so we handed in what you'd said.",
};

/** The AI interview: what to expect and a device check, then the interview by voice (LiveKit) or typed, against
 *  the server's clock. A reload or dropped connection rejoins; voice can switch to typing at any time. */
export function InterviewPage({ applicationId }: { applicationId: string }) {
  const queryClient = useQueryClient();
  const key = ["interview", applicationId];
  const q = useQuery({
    queryKey: key,
    retry: (n, err) => !(err instanceof ApiError && err.status === 404) && n < 2,
    queryFn: () => unwrap(api.GET("/v1/interview/sessions/by-application/{application_id}", { params: { path: { application_id: applicationId } } })),
    // Being prepared: look again. In voice: the transcript and the end come from the server.
    refetchInterval: (query) => {
      const d = query.state.data;
      if (query.state.error instanceof ApiError && query.state.error.status === 404) return 3000;
      if (d?.status === "preparing") return 3000;
      if (d?.status === "in_progress" && d.mode === "voice") return 2500;
      return false;
    },
  });
  const set = (next: Session) => {
    // The voice join only comes with Start: keep it across the polls that follow.
    queryClient.setQueryData<Session>(key, next);
    if (next.status !== "in_progress") void queryClient.invalidateQueries({ queryKey: ["applications", applicationId] });
  };
  const start = useMutation({
    mutationFn: ({ mode, report }: { mode: Mode; report: DeviceReport | null }) =>
      unwrap(api.POST("/v1/interview/sessions/{session_id}/start", { params: { path: { session_id: q.data!.id } }, body: { mode, device_check: report } })),
    onSuccess: set,
  });
  const s = q.data;
  const [voiceJoin, setVoiceJoin] = useState<Session["voice"]>(null);
  useEffect(() => {
    if (s?.voice) setVoiceJoin(s.voice);
  }, [s?.voice]);
  return (
    <CandidateShell title="AI interview">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link to="/applications/$applicationId" params={{ applicationId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
          <ArrowLeft className="size-4" aria-hidden /> Back to the application
        </Link>
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">AI interview</h2>
          {s?.title ? <p className="text-muted-foreground">{s.title}</p> : null}
        </div>
        {q.isPending ? (
          <Skeleton className="h-72" />
        ) : (q.error instanceof ApiError && q.error.status === 404) || s?.status === "preparing" ? (
          <Note tone="info" title="Your interview is being prepared">This takes a few seconds. This page updates by itself.</Note>
        ) : q.error ? (
          <Note tone="danger" title="Couldn't load your interview">{errorMessage(q.error)}</Note>
        ) : s ? (
          <>
            {start.error ? (
              <Note tone="danger" title={isProblem(start.error, "budget_exceeded") ? "Interviews are paused" : "The interview didn't start"}>
                {errorMessage(start.error)}
              </Note>
            ) : null}
            {s.status === "ready" ? <Intro s={s} starting={start.isPending} onStart={(mode, report) => start.mutate({ mode, report })} /> : null}
            {s.status === "in_progress" ? (
              <Running key={s.id} s={{ ...s, voice: s.voice ?? voiceJoin }} applicationId={applicationId} onChange={set} />
            ) : null}
            {s.status === "submitted" ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CircleCheck className="size-5 text-success-foreground" aria-hidden /> Interview handed in
                  </CardTitle>
                  <CardDescription>
                    {ENDED[s.ended_reason ?? ""] ?? ""} {s.submitted_at ? `Handed in ${dateTime(s.submitted_at)}.` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-sm">Thank you. You'll get a notification here when there's news.</CardContent>
                <CardFooter>
                  <Button asChild variant="outline">
                    <Link to="/applications/$applicationId" params={{ applicationId }}>
                      Back to the application
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ) : null}
            {s.status === "missed" ? (
              <Note tone="warning" title="The interview window has closed">
                {s.window_closes_at ? `It closed ${dateTime(s.window_closes_at)}. ` : ""}Contact the hiring team if you think this is wrong.
              </Note>
            ) : null}
            {s.status === "closed" ? <Note tone="info" title="This interview is closed">You withdrew this application.</Note> : null}
          </>
        ) : null}
      </div>
    </CandidateShell>
  );
}
