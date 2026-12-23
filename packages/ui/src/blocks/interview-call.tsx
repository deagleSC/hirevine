import { Bot, MicOff, PhoneOff, TriangleAlert, UserRound } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

import { AssessmentTimer } from "./assessment";

export type InterviewerState = "connecting" | "waiting" | "listening" | "thinking" | "speaking" | "disconnected";

const INTERVIEWER_WORDS: Record<InterviewerState, string> = {
  connecting: "Connecting…",
  waiting: "Joining the call…",
  listening: "Listening",
  thinking: "Thinking…",
  speaking: "Speaking",
  disconnected: "Disconnected",
};

const WARNING_WORDS: Record<string, string> = {
  conduct: "Language",
  off_topic: "Off topic",
  integrity: "Left the interview",
};

export interface CallTurn {
  ordinal: number;
  speaker: "interviewer" | "candidate";
  /** `warning` turns, and the notices the interviewer gives, stand out. */
  kind: string;
  text: string;
}

export interface CallWarning {
  category: string;
  /** Which one it is within its category. */
  number: number;
  detail: string;
}

export interface InterviewCallProps {
  /** The role, and whatever else names the interview. */
  title: string;
  secondsLeft: number | null;
  interviewer: InterviewerState;
  candidate: {
    name: string;
    speaking?: boolean;
    /** Typing or sending, in an interview without voice. */
    typing?: boolean;
    muted?: boolean;
    /** The candidate's own camera, shown only to them. */
    camera?: MediaStream | null;
  };
  transcript: CallTurn[];
  warnings?: CallWarning[];
  warningLimit?: number;
  /** Above the tiles: rejoin, go back to full screen, tap to hear. */
  notice?: ReactNode;
  /** In the call bar, before End: mute, camera. */
  controls?: ReactNode;
  /** Under the transcript: the answer box when there's no voice. */
  composer?: ReactNode;
  /** Left out once the interview is over and only the last words are playing. */
  onEnd?: () => void;
}

function Equalizer({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-4 items-center gap-0.5", className)} aria-hidden>
      {[0, 150, 300, 100].map((delay, i) => (
        <span
          key={i}
          className="h-full w-0.5 origin-center animate-pulse rounded-full bg-current motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms`, animationDuration: "700ms", scale: `1 ${[0.5, 1, 0.7, 0.4][i]}` }}
        />
      ))}
    </span>
  );
}

function Dots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="size-1.5 animate-bounce rounded-full bg-current motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  );
}

function Tile({ active, label, badge, children }: { active: boolean; label: ReactNode; badge?: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        "relative grid min-h-36 place-items-center overflow-hidden rounded-xl bg-muted ring-1 ring-border transition-shadow lg:min-h-0",
        active && "ring-2 ring-violet-foreground",
      )}
    >
      {children}
      <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 truncate rounded-md bg-background/85 px-2 py-1 text-xs font-medium backdrop-blur">
        {label}
      </span>
      {badge ? <span className="absolute top-2 right-2 rounded-full bg-background/85 px-2 py-1 text-xs backdrop-blur">{badge}</span> : null}
    </div>
  );
}

function SelfView({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  return <video ref={video} autoPlay muted playsInline aria-label="Your camera" className="absolute inset-0 size-full -scale-x-100 object-cover" />;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** The AI interview as a call: the interviewer and the candidate side by side, the live transcript on the right,
 *  and the call bar with a red End button at the bottom. Who is speaking shows on their tile and in the
 *  transcript. Warnings stay listed above the transcript for the whole interview. */
export function InterviewCall(props: InterviewCallProps) {
  const { interviewer, candidate, transcript, warnings = [], warningLimit = 3 } = props;
  const end = useRef<HTMLDivElement>(null);
  const busy = interviewer === "thinking" || interviewer === "speaking";
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [transcript.length, candidate.speaking, busy]);
  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden" aria-label="Interview call">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2">
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">AI interview</span>
          <span className="text-muted-foreground"> · {props.title}</span>
        </p>
        {props.secondsLeft !== null ? <AssessmentTimer secondsLeft={props.secondsLeft} /> : null}
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 md:p-4">
          {props.notice}
          <div className="grid flex-1 grid-cols-2 gap-3 lg:min-h-0">
            <Tile
              active={interviewer === "speaking"}
              label="Hirevine interviewer · AI"
              badge={
                <span className="flex items-center gap-1.5" role="status">
                  {interviewer === "speaking" ? <Equalizer className="text-violet-foreground" /> : null}
                  {INTERVIEWER_WORDS[interviewer]}
                </span>
              }
            >
              <span className="relative grid size-20 place-items-center rounded-full bg-violet text-violet-foreground md:size-28">
                {interviewer === "speaking" ? (
                  <span className="absolute inset-0 animate-ping rounded-full bg-violet opacity-60 motion-reduce:animate-none" aria-hidden />
                ) : null}
                <Bot className="relative size-9 md:size-12" aria-hidden />
              </span>
            </Tile>
            <Tile
              active={!!candidate.speaking}
              label={
                <>
                  {candidate.muted ? <MicOff className="size-3.5 shrink-0 text-danger-foreground" aria-label="Muted" /> : null}
                  <span className="truncate">{candidate.name} (you)</span>
                </>
              }
              badge={candidate.speaking ? <Equalizer className="text-violet-foreground" /> : null}
            >
              {candidate.camera ? (
                <SelfView stream={candidate.camera} />
              ) : (
                <span className="grid size-20 place-items-center rounded-full bg-background font-heading text-2xl font-semibold md:size-28 md:text-3xl" aria-hidden>
                  {initials(candidate.name)}
                </span>
              )}
            </Tile>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
            {props.controls}
            {props.onEnd ? (
              <Button variant="destructive" size="lg" className="h-11 rounded-full px-5" onClick={props.onEnd}>
                <PhoneOff aria-hidden /> End interview
              </Button>
            ) : null}
          </div>
          <p className="shrink-0 text-center text-xs text-muted-foreground">Transcribed for the hiring team. Audio and video aren't stored.</p>
        </div>
        <aside className="flex min-h-80 flex-col border-t lg:min-h-0 lg:w-96 lg:shrink-0 lg:border-t-0 lg:border-l" aria-label="Transcript panel">
          <h2 className="shrink-0 px-4 pt-3 pb-2 font-heading text-sm font-semibold">Transcript</h2>
          {warnings.length ? (
            <div className="mx-3 mb-2 shrink-0 rounded-md bg-warning px-3 py-2 text-xs text-warning-foreground" role="alert">
              <p className="flex items-center gap-1.5 font-medium">
                <TriangleAlert className="size-3.5" aria-hidden /> Warnings
              </p>
              <ul className="mt-1 flex max-h-28 flex-col gap-0.5 overflow-y-auto" aria-label="Warnings">
                {warnings.map((w, i) => (
                  <li key={i}>
                    <span className="font-medium">
                      {WARNING_WORDS[w.category] ?? w.category} {w.number} of {warningLimit}
                    </span>
                    : {w.detail}
                  </li>
                ))}
              </ul>
              <p className="mt-1">Three of the same kind end the interview.</p>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 max-lg:max-h-96" tabIndex={0} role="region" aria-label="Transcript">
            <ol className="flex flex-col gap-3" aria-label="Interview so far" aria-live="polite">
              {transcript.map((t) => (
                <Bubble key={t.ordinal} speaker={t.speaker} warning={t.kind === "warning" || t.kind === "notice"}>
                  {t.text}
                </Bubble>
              ))}
            </ol>
            <div className="mt-3 flex flex-col gap-3 text-xs text-muted-foreground empty:hidden">
              {candidate.speaking || candidate.typing ? (
                <p className="flex items-center justify-end gap-2">
                  {candidate.speaking ? "You're speaking" : "You're typing"} <Dots />
                </p>
              ) : null}
              {busy ? (
                <p className="flex items-center gap-2">
                  {interviewer === "speaking" ? <Equalizer /> : <Dots />} The interviewer is {interviewer}
                </p>
              ) : null}
            </div>
            <div ref={end} />
          </div>
          {props.composer ? <div className="shrink-0 border-t p-3">{props.composer}</div> : null}
        </aside>
      </div>
    </section>
  );
}

/** The same look as the manager's chats: your words in a neutral bubble, the AI's as plain text. */
function Bubble({ speaker, warning, children }: { speaker: "interviewer" | "candidate"; warning: boolean; children: ReactNode }) {
  const ai = speaker === "interviewer";
  return (
    <li className={cn("flex gap-2", !ai && "flex-row-reverse")}>
      <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", ai ? "bg-violet text-violet-foreground" : "bg-muted")}>
        {ai ? <Bot className="size-3.5" aria-label="Interviewer" /> : <UserRound className="size-3.5" aria-label="You" />}
      </span>
      <p
        className={cn(
          "max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap",
          !ai ? "bg-secondary text-secondary-foreground" : warning ? "bg-warning text-warning-foreground" : "px-0",
        )}
      >
        {children}
      </p>
    </li>
  );
}
