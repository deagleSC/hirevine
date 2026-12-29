import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Camera,
  CameraOff,
  CircleCheck,
  CircleX,
  Maximize,
  MessagesSquare,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  RotateCcw,
  Send,
  UserRoundCheck,
  Volume2,
  Wifi,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { AppPane, PaneSection } from "@hirevine/ui/blocks/app-pane";
import { InterviewCall } from "@hirevine/ui/blocks/interview-call";
import { Note } from "@hirevine/ui/blocks/note";
import { TaskSteps, TaskTime } from "@hirevine/ui/blocks/task";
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
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Progress } from "@hirevine/ui/components/progress";
import { useSidebar } from "@hirevine/ui/components/sidebar";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";
import { ApiError, errorMessage, isProblem, unwrap } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { browserName, browserSupportsVoice, measureRoundTrip, playChime, useMicLevel, type DeviceReport } from "../lib/device-check";
import { dateTime } from "../lib/format";
import { useVoiceRoom } from "../lib/interview-room";
import { useCamera, useFullscreen, useLeaving, type LeftKind } from "../lib/interview-screen";
import { CandidateShell } from "./shell";

type Session = components["schemas"]["InterviewSession"];
type Mode = "voice" | "typed";
type CameraControl = ReturnType<typeof useCamera>;
type FullscreenControl = ReturnType<typeof useFullscreen>;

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

function CameraPreview({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  return <video ref={video} autoPlay muted playsInline aria-label="Camera preview" className="mt-2 aspect-video w-full max-w-xs -scale-x-100 rounded-lg bg-muted object-cover" />;
}

/** Before the start: the browser, the microphone (permission and a live level), the speakers (a chime the
 *  candidate confirms), the camera (a preview for the candidate only), the connection and full screen. The
 *  interview needs a working microphone and, where the browser has it, full screen. */
function DeviceCheck({ s, camera, screen, onReport }: { s: Session; camera: CameraControl; screen: FullscreenControl; onReport: (r: DeviceReport) => void }) {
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
  const cameraReport: DeviceReport["camera"] =
    camera.state === "on" ? "ok" : camera.state === "blocked" || camera.state === "missing" ? camera.state : "skipped";
  useEffect(() => {
    onReport({
      mic: micReport,
      speaker,
      camera: cameraReport,
      fullscreen: screen.on,
      network_ms: rtt ?? null,
      browser: browserName(),
      voice_ok: supported && s.voice_available && micReport === "ok",
    });
  }, [micReport, speaker, cameraReport, screen.on, rtt, supported, s.voice_available, onReport]);

  return (
    <PaneSection title="Device check" description="The interview is a voice call. Headphones are recommended.">
      <div>
        <ul className="grid gap-x-8 gap-y-6 lg:grid-cols-2" aria-label="Device check">
          <Check ok={supported}>
            <span className="font-medium">Browser</span>
            <span className="block text-muted-foreground">
              {supported ? `${browserName()} is supported.` : "This browser does not support voice interviews. Use a recent version of Chrome, Edge, Firefox or Safari."}
            </span>
          </Check>
          <Check ok={mic.state === "listening" ? mic.heard || null : mic.state === "blocked" || mic.state === "missing" ? false : null}>
            <span className="font-medium">Microphone</span>
            <span className="block text-muted-foreground">
              {mic.state === "idle" || mic.state === "asking"
                ? "Allow microphone access when prompted, then say a few words."
                : mic.state === "blocked"
                  ? "Microphone access is blocked. Allow it in your browser's site settings and try again."
                  : mic.state === "missing"
                    ? "No microphone was detected. Connect one and try again."
                    : mic.heard
                      ? "Your microphone is working."
                      : "Speak at your normal volume."}
            </span>
            {mic.state === "listening" ? (
              <Progress value={Math.round(mic.level * 100)} className="mt-2 h-2 max-w-xs" aria-label="Microphone level" />
            ) : null}
            {mic.state !== "listening" && supported ? (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => void mic.start()} disabled={mic.state === "asking"}>
                {mic.state === "asking" ? <Spinner /> : <Mic aria-hidden />} {mic.state === "idle" || mic.state === "asking" ? "Test microphone" : "Try again"}
              </Button>
            ) : null}
          </Check>
          <Check ok={speaker === "ok" ? true : speaker === "not_heard" ? false : null}>
            <span className="font-medium">Speakers or headphones</span>
            <span className="block text-muted-foreground">
              {speaker === "ok"
                ? "Your audio output is working."
                : speaker === "not_heard"
                  ? "Increase the volume or connect headphones, then play the test sound again."
                  : "Play a test sound. Headphones are recommended to prevent echo."}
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
                  <Volume2 aria-hidden /> Play test sound
                </Button>
                <span className="text-sm">Did you hear the sound?</span>
                <Button variant={speaker === "ok" ? "default" : "ghost"} size="sm" onClick={() => setSpeaker("ok")} aria-pressed={speaker === "ok"}>
                  Yes
                </Button>
                <Button variant={speaker === "not_heard" ? "default" : "ghost"} size="sm" onClick={() => setSpeaker("not_heard")} aria-pressed={speaker === "not_heard"}>
                  No
                </Button>
              </span>
            ) : null}
          </Check>
          <Check ok={camera.state === "on" ? true : camera.state === "blocked" || camera.state === "missing" ? false : null}>
            <span className="font-medium">Camera</span> <span className="text-muted-foreground">(optional)</span>
            <span className="block text-muted-foreground">
              {camera.state === "blocked"
                ? "Camera access is blocked. Allow it in your browser's site settings, or continue without it."
                : camera.state === "missing"
                  ? "No camera was detected. You can continue without one."
                  : "Visible only to you. Video is never transmitted or recorded."}
            </span>
            {camera.stream ? <CameraPreview stream={camera.stream} /> : null}
            {supported ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                disabled={camera.state === "asking"}
                onClick={() => (camera.state === "on" ? camera.stop() : void camera.start())}
              >
                {camera.state === "asking" ? <Spinner /> : camera.state === "on" ? <CameraOff aria-hidden /> : <Camera aria-hidden />}
                {camera.state === "on" ? "Turn camera off" : "Turn camera on"}
              </Button>
            ) : null}
          </Check>
          <Check ok={rtt === undefined ? null : rtt !== null && rtt < 800}>
            <span className="font-medium">Connection</span>
            <span className="block text-muted-foreground">
              {rtt === undefined ? (
                "Checking…"
              ) : rtt === null ? (
                "Unable to reach Hirevine. Check your connection."
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Wifi className="size-3.5" aria-hidden /> {rtt} ms round trip.
                  {rtt >= 800 ? " This is slow for voice, and responses may be delayed." : " Suitable for voice."}
                </span>
              )}
            </span>
          </Check>
          {screen.supported ? (
            <Check ok={screen.on ? true : null}>
              <span className="font-medium">Full screen</span>
              <span className="block text-muted-foreground">
                {screen.on ? "Full screen is on. Remain in full screen until the interview ends." : "The interview runs in full screen. Close other applications before you begin."}
              </span>
              {!screen.on ? (
                <Button variant="outline" size="sm" className="mt-2" onClick={() => void screen.enter()}>
                  <Maximize aria-hidden /> Enter full screen
                </Button>
              ) : null}
            </Check>
          ) : null}
        </ul>
        {!s.voice_available ? (
          <div className="mt-4">
            <Note tone="info" title="Voice is currently unavailable">
              You can type your answers instead. They are scored in the same way.
            </Note>
          </div>
        ) : null}
      </div>
    </PaneSection>
  );
}

function Intro({
  s,
  camera,
  screen,
  onStart,
  starting,
  error,
}: {
  s: Session;
  camera: CameraControl;
  screen: FullscreenControl;
  onStart: (mode: Mode, report: DeviceReport | null) => void;
  starting: boolean;
  error: ReactNode;
}) {
  const uid = useId();
  const [report, setReport] = useState<DeviceReport | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Typing is only for when the server has no voice set up.
  const mode: Mode = s.voice_available ? "voice" : "typed";
  const missing = [
    mode === "voice" && !report?.voice_ok ? "check your microphone" : null,
    screen.supported && !screen.on ? "enter full screen" : null,
    !agreed ? "accept the terms" : null,
  ].filter(Boolean);
  return (
    <AppPane
      foot={
        <>
          <span className="text-sm text-muted-foreground" role="status">
            {missing.length ? `To continue, ${missing.join(", then ")}.` : "You are ready to begin. The timer starts when you confirm."}
          </span>
          <Button className="max-sm:w-full" disabled={missing.length > 0 || starting} onClick={() => setConfirming(true)}>
            {starting ? <Spinner /> : <Play aria-hidden />} Start interview
          </Button>
        </>
      }
    >
      {error}
      <div className="flex flex-col gap-1">
        {s.title ? <p className="text-muted-foreground">{s.title}</p> : null}
        <TaskTime deadline={s.window_closes_at} minutes={s.duration_minutes} verb="Start by" work="timed" />
      </div>
      <PaneSection title="How it works">
        <TaskSteps
          label="How the interview works"
          steps={[
            { icon: Mic, title: "Check your devices", detail: "Find a quiet place and test your microphone below. The timer has not started." },
            {
              icon: MessagesSquare,
              title: `Speak for ${s.duration_minutes} minutes`,
              detail: `An AI interviewer covers ${s.themes} topics from your experience and asks follow-up questions. You can ask it to repeat a question or to pause briefly.`,
            },
            { icon: UserRoundCheck, title: "Reviewed by the hiring team", detail: "The hiring team reviews the transcript and the AI score for each topic, with quotes from your answers. No audio or video is stored." },
          ]}
        />
      </PaneSection>
      <Note tone="warning" title="Conditions that end the interview early">
        <ul className="flex list-disc flex-col gap-1 pl-4">
          <li>Three warnings of the same type. A warning is issued for leaving this page{screen.supported ? " or full screen" : ""}, abusive language, or extended off-topic discussion.</li>
          <li>One minute of silence. The interviewer checks in after 30 seconds.</li>
          <li>The time limit, which cannot be paused. If your connection drops, return to this page immediately to continue.</li>
        </ul>
      </Note>
      <DeviceCheck s={s} camera={camera} screen={screen} onReport={setReport} />
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          The AI does not ask about age, family, health, religion or other personal matters, and you are not required to share them.
        </p>
        <div className="flex items-start gap-3">
          <Checkbox id={`${uid}-agree`} className="mt-0.5" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
          <label htmlFor={`${uid}-agree`} className="text-sm">
            I understand that the interviewer is an AI, that my answers are transcribed for the hiring team, and that leaving this page is recorded.
          </label>
        </div>
      </div>
      <Dialog open={confirming && !starting} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start the interview?</DialogTitle>
            <DialogDescription>
              The {s.duration_minutes}-minute timer starts now and cannot be paused.
              {mode === "voice" ? " The interviewer joins within a few seconds and speaks first." : " The first question appears immediately."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={() => onStart(mode, report)}>
              <Play aria-hidden /> Start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppPane>
  );
}

/** The answer box, for a server without voice (a developer's machine, or voice switched off). */
function TypedAnswer({
  s,
  onNext,
  onStale,
  onActivity,
}: {
  s: Session;
  onNext: (s: Session) => void;
  onStale: () => void;
  onActivity: (a: "idle" | "typing" | "sending") => void;
}) {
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
  const activity = send.isPending ? "sending" : text.trim() ? "typing" : "idle";
  useEffect(() => onActivity(activity), [activity, onActivity]);
  if (!s.current_question) return null;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() && !send.isPending) send.mutate();
      }}
    >
      {send.error && !isProblem(send.error, "stale_question") ? <Note tone="destructive" title="Your answer was not sent">{errorMessage(send.error)}</Note> : null}
      <Field>
        <FieldLabel htmlFor={`${uid}-answer`} className="sr-only">
          Your answer
        </FieldLabel>
        <Textarea
          id={`${uid}-answer`}
          rows={3}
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
        <FieldDescription>Answer in a few sentences, with a specific example where possible. Press Ctrl+Enter to send.</FieldDescription>
      </Field>
      <div>
        <Button type="submit" disabled={!text.trim() || send.isPending}>
          {send.isPending ? <Spinner /> : <Send aria-hidden />} {send.isPending ? "The interviewer is preparing a response" : "Send answer"}
        </Button>
      </div>
    </form>
  );
}

/** Folds the shell's sidebar away for the call, and brings it back after. */
function FoldSidebar() {
  const { setOpen } = useSidebar();
  const set = useRef(setOpen);
  set.current = setOpen;
  useEffect(() => {
    set.current(false);
    return () => set.current(true);
  }, []);
  return null;
}

/** The call. `over` means the server has closed the interview and the interviewer is saying its last words. */
function Running({
  s,
  over,
  applicationId,
  camera,
  screen,
  onChange,
  onOver,
}: {
  s: Session;
  over: boolean;
  applicationId: string;
  camera: CameraControl;
  screen: FullscreenControl;
  onChange: (s: Session) => void;
  onOver: () => void;
}) {
  const queryClient = useQueryClient();
  const auth = useAuth();
  const secondsLeft = useSecondsLeft(s);
  const [ending, setEnding] = useState(false);
  const [join, setJoin] = useState<Session["voice"]>(s.voice ?? null);
  const [dropped, setDropped] = useState(false);
  const [activity, setActivity] = useState<"idle" | "typing" | "sending">("idle");
  const refetch = () => void queryClient.invalidateQueries({ queryKey: ["interview", applicationId] });
  const inVoice = s.mode === "voice";
  const inRoom = inVoice && !!join && !dropped;
  const room = useVoiceRoom(inRoom ? join : null, {
    left: () => (over ? onOver() : setDropped(true)),
    interviewerLeft: () => (over ? onOver() : refetch()),
  });
  const rejoin = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/interview/sessions/{session_id}/start", { params: { path: { session_id: s.id } }, body: { mode: "voice" } })),
    onSuccess: (next) => {
      setJoin(next.voice ?? null);
      setDropped(false);
      onChange(next);
    },
  });
  const end = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/interview/sessions/{session_id}/end", { params: { path: { session_id: s.id } } })),
    onSuccess: (next) => {
      setEnding(false);
      onChange(next);
    },
  });
  const left = useMutation({
    mutationFn: (kind: LeftKind) => unwrap(api.POST("/v1/interview/sessions/{session_id}/events", { params: { path: { session_id: s.id } }, body: { kind } })),
    onSuccess: (next) => {
      void room.notify();
      onChange(next);
    },
  });
  // Only once in the call: before that, a permission prompt would look like leaving.
  useLeaving(!over && (inVoice ? room.ready : true), (kind) => left.mutate(kind));
  // Someone started or stopped speaking: the transcript has probably moved on.
  useEffect(() => {
    if (inRoom) refetch();
  }, [room.state]); // eslint-disable-line react-hooks/exhaustive-deps
  // Time's up: the server hands it in; look again so the page shows that.
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft <= 0) {
      const id = setTimeout(refetch, (s.grace_seconds + 2) * 1000);
      return () => clearTimeout(id);
    }
  }, [secondsLeft !== null && secondsLeft <= 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const notice = over ? (
    <Note tone="info" title="The interview has ended">{ENDED[s.ended_reason ?? ""] ?? ""} It has been submitted.</Note>
  ) : inVoice && !inRoom ? (
    <Note tone="warning" title={dropped ? "You have been disconnected" : "You are not connected to the call"}>
      <span className="flex flex-col items-start gap-2">
        <span>The timer is still running. Rejoin to continue where you left off.</span>
        <Button
          size="sm"
          disabled={rejoin.isPending}
          onClick={() => {
            if (screen.supported && !screen.on) void screen.enter();
            rejoin.mutate();
          }}
        >
          {rejoin.isPending ? <Spinner /> : <RotateCcw aria-hidden />} Rejoin call
        </Button>
        {rejoin.error ? <span>{errorMessage(rejoin.error)}</span> : null}
      </span>
    </Note>
  ) : room.needsTap && inRoom ? (
    <Note tone="info" title="Your browser has blocked audio">
      <Button size="sm" onClick={() => void room.startAudio()}>
        <Volume2 aria-hidden /> Enable audio
      </Button>
    </Note>
  ) : screen.supported && !screen.on ? (
    <Note tone="warning" title="Full screen is off">
      <Button size="sm" onClick={() => void screen.enter()}>
        <Maximize aria-hidden /> Return to full screen
      </Button>
    </Note>
  ) : null;

  return (
    <>
      <InterviewCall
        title={s.title}
        secondsLeft={over ? null : secondsLeft}
        interviewer={inVoice ? (inRoom ? room.state : "disconnected") : activity === "sending" ? "thinking" : "listening"}
        candidate={{
          name: auth.status === "signed-in" ? auth.user.display_name : "You",
          speaking: room.speaking,
          typing: activity === "typing",
          muted: inRoom && room.muted,
          camera: camera.stream,
        }}
        transcript={s.transcript}
        warnings={s.warnings}
        warningLimit={s.warning_limit}
        notice={notice}
        controls={
          <>
            {inRoom && !over ? (
              <Button variant="outline" size="lg" className="h-11 rounded-full" aria-pressed={room.muted} onClick={() => void room.toggleMute()}>
                {room.muted ? <MicOff aria-hidden /> : <Mic aria-hidden />} {room.muted ? "Unmute" : "Mute"}
              </Button>
            ) : null}
            {camera.state === "on" || camera.state === "off" ? (
              <Button
                variant="outline"
                size="lg"
                className="h-11 rounded-full"
                onClick={() => (camera.state === "on" ? camera.stop() : void camera.start())}
              >
                {camera.state === "on" ? <CameraOff aria-hidden /> : <Camera aria-hidden />} {camera.state === "on" ? "Camera off" : "Camera on"}
              </Button>
            ) : null}
          </>
        }
        composer={!inVoice && !over ? <TypedAnswer s={s} onNext={onChange} onStale={refetch} onActivity={setActivity} /> : null}
        onEnd={over ? undefined : () => setEnding(true)}
      />
      <Dialog open={ending && !over} onOpenChange={setEnding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End the interview?</DialogTitle>
            <DialogDescription>Your answers so far will be submitted and scored. You cannot return to the interview.</DialogDescription>
          </DialogHeader>
          {end.error ? <Note tone="destructive" title={errorMessage(end.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Continue interview</Button>
            </DialogClose>
            <HoldButton icon={<PhoneOff aria-hidden />} action="End and submit" busy={end.isPending} onConfirm={() => end.mutate()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const ENDED: Record<string, string> = {
  completed: "The interviewer completed all questions.",
  ended_early: "You ended the interview.",
  time_up: "The time limit was reached and your answers were submitted.",
  conduct: "The interview ended after three language warnings.",
  off_topic: "The interview ended after three off-topic warnings.",
  integrity: "The interview ended after three warnings for leaving the interview screen.",
  inactivity: "The interview closed after one minute without a response.",
};
/** Endings the interviewer says out loud: the call stays up while it does. */
const SPOKEN = new Set(["completed", "conduct", "off_topic", "integrity", "inactivity"]);
const LAST_WORDS_MS = 25_000;

/** The AI interview: what to expect and a device check, then a voice call (LiveKit) against the server's clock.
 *  A reload or dropped connection rejoins. */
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
  const camera = useCamera();
  const screen = useFullscreen();
  const [voiceJoin, setVoiceJoin] = useState<Session["voice"]>(null);
  useEffect(() => {
    if (s?.voice) setVoiceJoin(s.voice);
  }, [s?.voice]);
  // The server closes the interview before the interviewer has finished saying so: keep the call up until it leaves.
  const inCall = useRef(false);
  const [heard, setHeard] = useState(false);
  if (s?.status === "in_progress" && s.mode === "voice" && voiceJoin) inCall.current = true;
  const over = s?.status === "submitted" && inCall.current && !heard && SPOKEN.has(s.ended_reason ?? "");
  useEffect(() => {
    if (!over) return;
    const id = setTimeout(() => setHeard(true), LAST_WORDS_MS);
    return () => clearTimeout(id);
  }, [over]);
  const running = s?.status === "in_progress" || over;
  const finished = !!s && !running && s.status !== "ready" && s.status !== "preparing";
  const { exit } = screen;
  const { stop } = camera;
  useEffect(() => {
    if (!finished) return;
    void exit();
    stop();
  }, [finished, exit, stop]);
  // Leaving the page by a link ends full screen too.
  useEffect(() => () => void exit(), [exit]);
  if (s && running) {
    return (
      <CandidateShell title="AI interview" fill task>
        <FoldSidebar />
        <Running
          key={s.id}
          s={{ ...s, voice: s.voice ?? voiceJoin }}
          over={over}
          applicationId={applicationId}
          camera={camera}
          screen={screen}
          onChange={set}
          onOver={() => setHeard(true)}
        />
      </CandidateShell>
    );
  }
  const startError = start.error ? (
    <Note tone="destructive" title={isProblem(start.error, "budget_exceeded") ? "Interviews are paused" : "Unable to start the interview"}>
      {errorMessage(start.error)}
    </Note>
  ) : null;
  return (
    <CandidateShell title="AI interview" crumbs={[{ title: "My applications", href: "/" }, { title: "Application", href: `/applications/${applicationId}` }]} fill task>
      {s?.status === "ready" ? (
        <Intro s={s} camera={camera} screen={screen} starting={start.isPending} error={startError} onStart={(mode, report) => start.mutate({ mode, report })} />
      ) : (
      <AppPane>
        {q.isPending ? (
          <Skeleton className="h-72" />
        ) : (q.error instanceof ApiError && q.error.status === 404) || s?.status === "preparing" ? (
          <Note tone="info" title="Your interview is being prepared">This takes a few seconds. This page updates automatically.</Note>
        ) : q.error ? (
          <Note tone="destructive" title="Unable to load your interview">{errorMessage(q.error)}</Note>
        ) : s ? (
          <>
            {s.status === "submitted" ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CircleCheck className="size-5 text-success-foreground" aria-hidden /> Interview submitted
                  </CardTitle>
                  <CardDescription>
                    {ENDED[s.ended_reason ?? ""] ?? ""} {s.submitted_at ? `Submitted ${dateTime(s.submitted_at)}.` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-sm">Thank you. The hiring team will review it next. You will be notified here of any update.</CardContent>
                <CardFooter>
                  <Button asChild variant="outline">
                    <Link to="/applications/$applicationId" params={{ applicationId }}>
                      Back to application
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ) : null}
            {s.status === "missed" ? (
              <Note tone="warning" title="The interview window has closed">
                {s.window_closes_at ? `It closed ${dateTime(s.window_closes_at)}. ` : ""}Contact the hiring team if you believe this is incorrect.
              </Note>
            ) : null}
            {s.status === "closed" ? <Note tone="info" title="This interview is closed">You withdrew this application.</Note> : null}
          </>
        ) : null}
      </AppPane>
      )}
    </CandidateShell>
  );
}
