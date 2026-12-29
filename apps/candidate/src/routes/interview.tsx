import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera, CameraOff, Check, Globe, Headphones, Maximize, Mic, MicOff, PhoneOff, RotateCcw, Volume2, Wifi, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { InterviewCall } from "@hirevine/ui/blocks/interview-call";
import { Note } from "@hirevine/ui/blocks/note";
import { PaneSection } from "@hirevine/ui/blocks/pane-section";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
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
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { cn } from "@hirevine/ui/lib/utils";
import { ApiError, errorMessage, isProblem, unwrap } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { browserName, browserSupportsVoice, measureRoundTrip, playChime, useMicLevel, type DeviceReport } from "../lib/device-check";
import { useApplication } from "../lib/application";
import { dateTime } from "../lib/format";
import { useVoiceRoom } from "../lib/interview-room";
import { useCamera, useFullscreen, useLeaving, type LeftKind } from "../lib/interview-screen";
import { CandidateShell } from "./shell";

type Session = components["schemas"]["InterviewSession"];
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

/** One thing to have ready: its icon turns green when it works, with the way to test or fix it at the end. */
function SetupRow({ icon: Icon, ok, title, detail, end, children }: { icon: LucideIcon; ok: boolean | null; title: ReactNode; detail: ReactNode; end?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-md", ok ? "bg-success text-success-foreground" : ok === false ? "bg-danger text-danger-foreground" : "bg-quiet")}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:pl-13 max-sm:empty:hidden">{end}</div>
    </li>
  );
}

const Good = ({ children }: { children: ReactNode }) => <Badge variant="success"><Check aria-hidden /> {children}</Badge>;

/** The microphone's level, as bars that move with the voice. */
function MicLevel({ level }: { level: number }) {
  return (
    <span role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} className="flex h-6 items-center gap-1 text-success-foreground">
      {[0.4, 0.7, 1, 0.8, 0.5, 0.9, 0.4].map((h, i) => (
        <span key={i} className="h-full w-0.5 rounded-full bg-current transition-transform" style={{ scale: `1 ${Math.max(0.15, h * Math.min(1, level * 1.5))}` }} />
      ))}
    </span>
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
  const [played, setPlayed] = useState(false);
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
    <PaneSection title="Your setup" description="The interview is a voice call. Headphones help to prevent echo.">
      <ul className="divide-y border-y" aria-label="Your setup">
        <SetupRow
          icon={Globe}
          ok={supported}
          title="Browser"
          detail={supported ? `${browserName()} works for voice interviews` : "This browser does not support voice interviews. Use a recent version of Chrome, Edge, Firefox or Safari."}
          end={supported ? <Good>Supported</Good> : null}
        />
        <SetupRow
          icon={Mic}
          ok={mic.state === "listening" ? mic.heard || null : mic.state === "blocked" || mic.state === "missing" ? false : null}
          title="Microphone"
          detail={
            mic.state === "idle" || mic.state === "asking"
              ? "Allow microphone access when prompted, then say a few words."
              : mic.state === "blocked"
                ? "Microphone access is blocked. Allow it in your browser's site settings and try again."
                : mic.state === "missing"
                  ? "No microphone was detected. Connect one and try again."
                  : mic.heard
                    ? "We can hear you"
                    : "Say a few words at your normal volume."
          }
          end={
            mic.state === "listening" ? (
              <MicLevel level={mic.level} />
            ) : supported ? (
              <Button variant="outline" size="sm" onClick={() => void mic.start()} disabled={mic.state === "asking"}>
                {mic.state === "asking" ? <Spinner /> : null} {mic.state === "idle" || mic.state === "asking" ? "Test microphone" : "Try again"}
              </Button>
            ) : null
          }
        />
        <SetupRow
          icon={Headphones}
          ok={speaker === "ok" ? true : speaker === "not_heard" ? false : null}
          title="Speakers or headphones"
          detail={
            speaker === "ok"
              ? "You can hear us"
              : speaker === "not_heard"
                ? "Turn the volume up or connect headphones, then play the sound again."
                : played
                  ? "Did you hear the sound?"
                  : "Play a test sound."
          }
          end={
            supported ? (
              <>
                {played && speaker !== "ok" ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setSpeaker("ok")}>Yes, I heard it</Button>
                    <Button variant="ghost" size="sm" onClick={() => { setSpeaker("not_heard"); setPlayed(false); }}>No</Button>
                  </>
                ) : null}
                {speaker === "ok" ? (
                  <Good>Working</Good>
                ) : !played ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={chiming}
                    onClick={async () => {
                      setChiming(true);
                      await playChime().catch(() => undefined);
                      setChiming(false);
                      setPlayed(true);
                    }}
                  >
                    Play test sound
                  </Button>
                ) : null}
              </>
            ) : null
          }
        />
        <SetupRow
          icon={Wifi}
          ok={rtt === undefined ? null : rtt !== null && rtt < 800}
          title="Connection"
          detail={
            rtt === undefined
              ? "Checking…"
              : rtt === null
                ? "Unable to reach Hirevine. Check your connection."
                : rtt >= 800
                  ? `Slow for voice (${rtt} ms). Answers may be delayed.`
                  : "Good enough for voice"
          }
          end={rtt != null && rtt < 800 ? <Good>Good</Good> : null}
        />
        <SetupRow
          icon={Camera}
          ok={camera.state === "on" ? true : camera.state === "blocked" || camera.state === "missing" ? false : null}
          title={<>Camera <span className="font-normal text-muted-foreground">(optional)</span></>}
          detail={
            camera.state === "blocked"
              ? "Camera access is blocked. Allow it in your browser's site settings, or continue without it."
              : camera.state === "missing"
                ? "No camera was detected. You can continue without one."
                : "Only you see it. Video is never sent or recorded."
          }
          end={
            supported ? (
              <Button variant="outline" size="sm" disabled={camera.state === "asking"} onClick={() => (camera.state === "on" ? camera.stop() : void camera.start())}>
                {camera.state === "asking" ? <Spinner /> : null} {camera.state === "on" ? "Turn camera off" : "Turn camera on"}
              </Button>
            ) : null
          }
        >
          {camera.stream ? <CameraPreview stream={camera.stream} /> : null}
        </SetupRow>
        {screen.supported ? (
          <SetupRow
            icon={Maximize}
            ok={screen.on ? true : null}
            title="Full screen"
            detail={screen.on ? "Stay in full screen until the interview ends." : "The interview runs in full screen. Close other apps first."}
            end={screen.on ? <Good>On</Good> : <Button variant="outline" size="sm" onClick={() => void screen.enter()}>Enter full screen</Button>}
          />
        ) : null}
      </ul>
    </PaneSection>
  );
}

function Intro({
  s,
  shell,
  company,
  camera,
  screen,
  onStart,
  starting,
  error,
}: {
  s: Session;
  shell: Omit<ComponentProps<typeof CandidateShell>, "children">;
  company: string;
  camera: CameraControl;
  screen: FullscreenControl;
  onStart: (report: DeviceReport | null) => void;
  starting: boolean;
  error: ReactNode;
}) {
  const uid = useId();
  const [report, setReport] = useState<DeviceReport | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const missing = [
    !report?.voice_ok ? "check your microphone" : null,
    screen.supported && !screen.on ? "enter full screen" : null,
    !agreed ? "accept the terms" : null,
  ].filter(Boolean);
  return (
    <CandidateShell
      {...shell}
      foot={
        <>
          <span className={cn("text-sm text-muted-foreground", !missing.length && "max-sm:hidden")} role="status">
            {!s.voice_available
              ? "Interviews can't start right now."
              : missing.length
                ? `To continue, ${missing.join(", then ")}.`
                : s.window_closes_at ? `You can start any time before ${dateTime(s.window_closes_at)}.` : "You are ready to begin."}
          </span>
          <Button className="max-sm:shrink-0" disabled={!s.voice_available || missing.length > 0 || starting} onClick={() => setConfirming(true)}>
            {starting ? <Spinner /> : null} Start interview
          </Button>
        </>
      }
    >
      {error}
      {!s.voice_available ? (
        <Note tone="warning" title="Interviews can't start right now">
          Voice is unavailable at the moment. Nothing is lost: come back later, and contact support if your time to start is running out.
        </Note>
      ) : null}
      <DeviceCheck s={s} camera={camera} screen={screen} onReport={setReport} />
      <PaneSection title="What to expect">
        <ul className="flex flex-col gap-2 text-sm">
          {[
            `${s.themes} topics from your resume, with follow-up questions`,
            "Answer out loud. You can ask to hear a question again or to pause briefly",
            `It ends on its own after ${s.duration_minutes} minutes. The timer cannot be paused`,
            `A person at ${company || "the company"} reviews the transcript and the AI score`,
            "It does not ask about age, family, health, religion or other personal matters",
          ].map((line) => (
            <li key={line} className="flex items-start gap-3"><Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> {line}</li>
          ))}
        </ul>
      </PaneSection>
      <Note tone="warning" title="What ends the interview early">
        <ul className="flex list-disc flex-col gap-1 pl-4">
          <li>Three warnings of the same type, for leaving this page{screen.supported ? " or full screen" : ""}, abusive language, or long off-topic discussion.</li>
          <li>One minute of silence. The interviewer checks in after 30 seconds.</li>
          <li>The time limit. If your connection drops, come straight back to this page to continue.</li>
        </ul>
      </Note>
      <div className="flex items-start gap-3">
        <Checkbox id={`${uid}-agree`} className="mt-0.5" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
        <label htmlFor={`${uid}-agree`} className="text-sm">
          I understand the interviewer is an AI. My answers are transcribed for this application, the audio is not stored, and leaving this page is recorded.
        </label>
      </div>
      <Dialog open={confirming && !starting} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start the interview?</DialogTitle>
            <DialogDescription>
              The {s.duration_minutes}-minute timer starts now and cannot be paused.
              {" "}The interviewer joins within a few seconds and speaks first.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={() => onStart(report)}>
              Start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CandidateShell>
  );
}

/** The call. `over` means the server has closed the interview and the interviewer is saying its last words. */
function Running({
  s,
  over,
  applicationId,
  company,
  camera,
  screen,
  onChange,
  onOver,
}: {
  s: Session;
  over: boolean;
  applicationId: string;
  company: string;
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
        company={company}
        startedAt={s.started_at}
        secondsLeft={over ? null : secondsLeft}
        interviewer={inVoice ? (inRoom ? room.state : "disconnected") : "listening"}
        candidate={{
          name: auth.status === "signed-in" ? auth.user.display_name : "You",
          speaking: room.speaking,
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
              <Button variant="outline" size="icon" className="size-11 rounded-full" aria-pressed={room.muted} aria-label={room.muted ? "Unmute" : "Mute"} onClick={() => void room.toggleMute()}>
                {room.muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}
              </Button>
            ) : null}
            {camera.state === "on" || camera.state === "off" ? (
              <Button
                variant="outline"
                size="icon"
                className="size-11 rounded-full"
                aria-label={camera.state === "on" ? "Turn camera off" : "Turn camera on"}
                onClick={() => (camera.state === "on" ? camera.stop() : void camera.start())}
              >
                {camera.state === "on" ? <CameraOff aria-hidden /> : <Camera aria-hidden />}
              </Button>
            ) : null}
          </>
        }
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
    mutationFn: (report: DeviceReport | null) =>
      unwrap(api.POST("/v1/interview/sessions/{session_id}/start", { params: { path: { session_id: q.data!.id } }, body: { mode: "voice", device_check: report } })),
    onSuccess: set,
  });
  const s = q.data;
  const { app, role, stage, back } = useApplication(applicationId, "ai_interview");
  const shell = { title: "AI interview", back, head: { description: [stage, role].filter(Boolean).join(" · ") } };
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
        <Running
          key={s.id}
          s={{ ...s, voice: s.voice ?? voiceJoin }}
          over={over}
          applicationId={applicationId}
          company={app?.company ?? ""}
          camera={camera}
          screen={screen}
          onChange={set}
          onOver={() => setHeard(true)}
        />
    );
  }
  const startError = start.error ? (
    <Note tone="destructive" title={isProblem(start.error, "budget_exceeded") ? "Interviews are paused" : "Unable to start the interview"}>
      {errorMessage(start.error)}
    </Note>
  ) : null;
  if (s?.status === "ready") {
    return (
      <Intro
        s={s}
        shell={{ ...shell, title: "Before your AI interview", head: { description: [stage, `about ${s.duration_minutes} minutes`, "you'll talk to an AI interviewer, not a person"].filter(Boolean).join(" · ") } }}
        company={app?.company ?? ""}
        camera={camera}
        screen={screen}
        starting={start.isPending}
        error={startError}
        onStart={(report) => start.mutate(report)}
      />
    );
  }
  return (
    <CandidateShell
      {...shell}
      foot={
        finished ? (
          <Button asChild variant="outline">
            <Link to="/applications/$applicationId" params={{ applicationId }}>Back to application</Link>
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <Skeleton className="h-72" />
      ) : (q.error instanceof ApiError && q.error.status === 404) || s?.status === "preparing" ? (
        <Note tone="info" title="Your interview is being prepared">This takes a few seconds. This page updates automatically.</Note>
      ) : q.error ? (
        <Note tone="destructive" title="Unable to load your interview">{errorMessage(q.error)}</Note>
      ) : s?.status === "submitted" ? (
        <Note tone="success" title="Interview submitted">
          {ENDED[s.ended_reason ?? ""] ?? ""} {s.submitted_at ? `Submitted ${dateTime(s.submitted_at)}. ` : ""}
          Thank you. The hiring team will review it next. You will be notified here of any update.
        </Note>
      ) : s?.status === "missed" ? (
        <Note tone="warning" title="The interview window has closed">
          {s.window_closes_at ? `It closed ${dateTime(s.window_closes_at)}. ` : ""}Contact the hiring team if you believe this is incorrect.
        </Note>
      ) : s?.status === "closed" ? (
        <Note tone="info" title="This interview is closed">No further action is needed.</Note>
      ) : null}
    </CandidateShell>
  );
}
