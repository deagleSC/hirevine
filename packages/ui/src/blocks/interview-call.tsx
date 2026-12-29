import { Captions, Mic, MicOff, PanelRightClose, PhoneOff, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@hirevine/ui/components/dialog";
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { cn } from "@hirevine/ui/lib/utils";

import { AssessmentTimer, formatClock } from "./assessment";
import { HirevineMark } from "./hirevine-mark";
import { initials } from "./person-avatar";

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
  at?: string;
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
  /** Who the transcript goes to. */
  company?: string;
  /** With it, each turn shows how far into the interview it came. */
  startedAt?: string | null;
  secondsLeft: number | null;
  interviewer: InterviewerState;
  candidate: {
    name: string;
    speaking?: boolean;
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
  /** Left out once the interview is over and only the last words are playing. */
  onEnd?: () => void;
}

function Equalizer({ moving }: { moving: boolean }) {
  return (
    <span className="inline-flex h-10 items-center gap-1" aria-hidden>
      {[0, 150, 300, 100, 220].map((delay, i) => (
        <span
          key={i}
          className={cn("h-full w-1 origin-center rounded-full bg-current transition-transform", moving && "animate-pulse")}
          style={{ animationDelay: `${delay}ms`, animationDuration: "700ms", scale: `1 ${moving ? [0.5, 1, 0.7, 0.9, 0.4][i] : 0.2}` }}
        />
      ))}
    </span>
  );
}

function Dots() {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden>
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="size-1 animate-bounce rounded-full bg-current" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  );
}

/** One side of the call. Whoever is speaking has the orange edge and the dots. */
function Tile({ active, label, state, children }: { active: boolean; label: ReactNode; state?: string; children: ReactNode }) {
  return (
    <div className={cn("relative grid min-h-0 place-items-center overflow-hidden rounded-xl border-2 bg-card transition-colors", active ? "border-primary" : "border-transparent")}>
      {children}
      <span className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 truncate rounded-md bg-background/85 px-2.5 py-1 text-xs font-medium">
        {label}
      </span>
      <span className="absolute top-3 right-3" role="status">
        {active ? (
          <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
            <Dots /> <span className="sr-only">Speaking</span>
          </span>
        ) : state ? (
          <span className="rounded-full bg-background/85 px-2.5 py-1 text-xs text-muted-foreground">{state}</span>
        ) : null}
      </span>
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

/** What has been said, latest last, with who sees it. */
function Transcript({ transcript, startedAt, company, line }: Pick<InterviewCallProps, "transcript" | "startedAt" | "company"> & { line: string | null }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [transcript.length, line]);
  const from = startedAt ? new Date(startedAt).getTime() : null;
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset" tabIndex={0} role="region" aria-label="Transcript">
        {/* mt-auto: a short transcript sits at the bottom, next to what comes next. */}
        <ol className="mt-auto flex flex-col gap-4" aria-label="Interview so far" aria-live="polite">
          {transcript.map((t) => {
            const notice = t.kind === "warning" || t.kind === "notice";
            return (
              <li key={t.ordinal} className={cn("text-sm", notice && "rounded-md bg-warning px-3 py-2 text-warning-foreground")}>
                <p className="flex items-baseline gap-1.5">
                  <span className="font-semibold">{t.speaker === "interviewer" ? "Hirevine" : "You"}</span>
                  {t.at && from !== null ? <span className={cn("text-xs tabular-nums", !notice && "text-muted-foreground")}>{formatClock((new Date(t.at).getTime() - from) / 1000)}</span> : null}
                </p>
                <p className={cn("leading-relaxed whitespace-pre-wrap", !notice && "text-foreground/80")}>{t.text}</p>
              </li>
            );
          })}
        </ol>
        {line ? <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">{line} <Dots /></p> : null}
        <div ref={end} />
      </div>
      <p className="shrink-0 border-t p-4 text-xs text-muted-foreground">
        Audio and video are not stored. {company || "The hiring team"} sees this transcript with your application.
      </p>
    </>
  );
}

/** The AI interview as a call that fills the screen: the interviewer and the candidate side by side, the live
 *  transcript in a panel that can be closed (a drawer on phones), and the call bar with End at the bottom. Warnings
 *  stay listed above the tiles for the whole interview. */
export function InterviewCall(props: InterviewCallProps) {
  const { interviewer, candidate, transcript, warnings = [], warningLimit = 3 } = props;
  useTabTitle("AI interview");
  const mobile = useIsMobile();
  const [picked, setOpen] = useState<boolean | null>(null);
  const open = picked ?? !mobile;
  const line = candidate.speaking ? "You are speaking" : interviewer === "thinking" || interviewer === "speaking" ? `The interviewer is ${interviewer}` : null;
  const body = <Transcript transcript={transcript} startedAt={props.startedAt} company={props.company} line={line} />;
  return (
    <section className="flex h-svh flex-col overflow-hidden bg-background" aria-label="Interview call">
      <header className="flex h-14 shrink-0 items-center gap-3 px-4">
        <HirevineMark size={26} className="shrink-0 rounded-md" />
        <h1 className="shrink-0 font-heading font-semibold">AI interview</h1>
        <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground max-md:invisible">{[props.title, props.company].filter(Boolean).join(" · ")}</p>
        {props.secondsLeft !== null ? <AssessmentTimer secondsLeft={props.secondsLeft} plain /> : null}
      </header>
      {props.notice || warnings.length ? (
        <div className="flex shrink-0 flex-col gap-3 px-3 pb-3">
          {props.notice}
          {warnings.length ? (
            <div className="rounded-lg bg-warning px-4 py-3 text-sm text-warning-foreground" role="alert">
              <p className="flex items-center gap-2 font-medium">
                <TriangleAlert className="size-4" aria-hidden /> Three warnings of the same type end the interview
              </p>
              <ul className="mt-1 flex max-h-20 flex-col gap-0.5 overflow-y-auto pl-6" aria-label="Warnings">
                {warnings.map((w, i) => (
                  <li key={i}>
                    <span className="font-medium">{WARNING_WORDS[w.category] ?? w.category} {w.number} of {warningLimit}</span>: {w.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-3 px-3">
        <div className="grid min-w-0 flex-1 gap-3 max-md:grid-rows-2 md:grid-cols-2">
          <Tile active={interviewer === "speaking"} state={INTERVIEWER_WORDS[interviewer]} label="Hirevine interviewer · AI">
            <span className="orb grid size-28 place-items-center rounded-full text-primary-foreground md:size-40">
              <Equalizer moving={interviewer === "speaking"} />
            </span>
          </Tile>
          <Tile
            active={!!candidate.speaking}
            label={
              <>
                {candidate.muted ? <MicOff className="size-3.5 shrink-0 text-danger-foreground" aria-label="Muted" /> : <Mic className="size-3.5 shrink-0" aria-hidden />}
                <span className="truncate">{candidate.name.split(" ")[0]} (you)</span>
              </>
            }
          >
            {candidate.camera ? (
              <SelfView stream={candidate.camera} />
            ) : (
              <span
                className={cn("grid size-24 place-items-center rounded-full bg-quiet font-heading text-3xl font-semibold ring-offset-4 ring-offset-card md:size-28", candidate.speaking && "ring-2 ring-success-foreground/60")}
                aria-hidden
              >
                {initials(candidate.name)}
              </span>
            )}
          </Tile>
        </div>
        {open && !mobile ? (
          <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-xl border bg-card max-lg:w-64" aria-label="Transcript panel">
            <div className="flex h-14 shrink-0 items-center gap-2 border-b pr-2 pl-4">
              <h2 className="type-section">Transcript</h2>
              <Badge variant="success">Live</Badge>
              <Button variant="ghost" size="icon" className="ml-auto" aria-label="Close transcript" onClick={() => setOpen(false)}><PanelRightClose aria-hidden /></Button>
            </div>
            {body}
          </aside>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center justify-center gap-3 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {props.controls}
        <Button
          variant={open ? "secondary" : "outline"}
          size="icon"
          className="size-11 rounded-full"
          aria-pressed={open}
          aria-label="Transcript"
          onClick={() => setOpen(!open)}
        >
          <Captions aria-hidden />
        </Button>
        {props.onEnd ? (
          <Button variant="destructive" size="lg" className="h-11 rounded-full px-5" onClick={props.onEnd}>
            <PhoneOff aria-hidden /> End interview
          </Button>
        ) : null}
      </div>
      {mobile ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="flex h-[70svh] flex-col gap-0 p-0!">
            <div className="flex shrink-0 items-center gap-2 border-b px-4 pb-3">
              <DialogTitle>Transcript</DialogTitle>
              <Badge variant="success">Live</Badge>
              <DialogDescription className="sr-only">What has been said so far</DialogDescription>
            </div>
            {body}
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
