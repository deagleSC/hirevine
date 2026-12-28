import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";
import { Bot, Check, MousePointer2, Quote, UserRound } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

// One resume line, from application to outcome. On wide screens the six pictures share one place and scrolling plays
// them, with the line travelling between them (the scene is in app/globals.css). Everywhere else they are six panels
// down the page. The pictures are drawings of the product, so the words beside them carry the meaning.

const LINE = "Built REST APIs in Python with FastAPI for payments at 3k requests a second.";

function Line() {
  return (
    <p className="story-line flex h-16 items-center gap-3 rounded-lg bg-card px-4 shadow-raised ring-1 ring-primary text-sm font-medium">
      <Quote className="size-4 shrink-0 text-link" aria-hidden />
      <span>{LINE}</span>
    </p>
  );
}

/** A picture: what is above the line, the line, and what is below it. The heights match the line's stops in mk-travel. */
function Picture({ above, children, className }: { above: ReactNode; children: ReactNode; className: string }) {
  return (
    <>
      <div className={cn("flex flex-col gap-3 pb-4", className)}>{above}</div>
      <Line />
      <div className="flex flex-col gap-3 pt-4">{children}</div>
    </>
  );
}

// How far down the line sits. Only the scene needs exact heights.
const SLOT = { low: "slot-low", middle: "slot-middle", high: "slot-high" };

function Covered({ children, cover }: { children: string; cover: boolean }) {
  return (
    <span className="relative w-fit">
      {children}
      {cover ? <span className="story-cover absolute -inset-x-1 inset-y-0 rounded-sm bg-foreground" /> : null}
    </span>
  );
}

function Resume({ covered }: { covered: boolean }) {
  return (
    <Picture
      className={SLOT.low}
      above={
        <>
          <p className="font-heading text-2xl font-bold"><Covered cover={covered}>Aarav Kulkarni</Covered></p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <Covered cover={covered}>aarav@example.com</Covered>
            <Covered cover={covered}>+91 98450 12345</Covered>
          </p>
          <p className="mt-2 border-t pt-4 font-heading font-semibold">Senior Backend Engineer, 7 years</p>
        </>
      }
    >
      {[
        "Owned the PostgreSQL schema and data modelling for the ledger; tuned slow queries.",
        "Ran every service on AWS (ECS, RDS) with Docker and Terraform.",
        "Mentored two engineers and led the Kafka migration for payment events.",
        "Education: B.Tech, 2016",
      ].map((l) => <p key={l} className="px-4 text-sm text-muted-foreground">{l}</p>)}
    </Picture>
  );
}

function Score() {
  return (
    <Picture className={SLOT.middle} above={<><p className="font-heading text-lg font-semibold">Resume analysis</p><p className="text-sm text-muted-foreground">Evidence, from line 4</p></>}>
      <div className="flex items-center justify-between gap-3 pt-2">
        <p className="font-heading font-semibold">Python and FastAPI APIs</p>
        <p className="story-detail font-semibold tabular-nums">4 / 4</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted shadow-well"><div className="story-bar h-full rounded-full bg-primary" /></div>
      <p className="story-detail flex items-center gap-2 text-sm text-muted-foreground"><Check className="size-4 text-success-foreground" aria-hidden /> The quote is in the resume, word for word</p>
      <div className="mt-4 flex flex-col gap-3 border-t pt-5 text-sm text-muted-foreground">
        {["PostgreSQL schema and data modelling", "Running services on AWS", "Mentored engineers"].map((c) => (
          <p key={c} className="flex justify-between gap-3"><span>{c}</span><span>Its own quote</span></p>
        ))}
      </div>
    </Picture>
  );
}

function Interview() {
  return (
    <Picture className={SLOT.high} above={<p className="font-heading text-lg font-semibold">AI interview</p>}>
      <div className="flex items-start gap-3 pt-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-violet text-violet-foreground"><Bot className="size-4" aria-hidden /></span>
        <p className="rounded-lg bg-card px-4 py-3 shadow-raised-sm text-sm">You built payments APIs at 3k requests a second. How did you stop a retry from paying twice?</p>
      </div>
      <div className="story-detail flex items-start justify-end gap-3">
        <p className="rounded-lg bg-secondary px-4 py-3 text-sm text-secondary-foreground">
          Each request carries an idempotency key, stored with a unique index. A retry with the same key gets the first response back.
        </p>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted"><UserRound className="size-4" aria-hidden /></span>
      </div>
      <div className="story-detail flex items-start gap-3" style={{ "--after": "8%" } as CSSProperties}>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-violet text-violet-foreground"><Bot className="size-4" aria-hidden /></span>
        <p className="rounded-lg bg-card px-4 py-3 shadow-raised-sm text-sm">And if two retries arrive at the same moment?</p>
      </div>
      <p className="text-sm text-muted-foreground">Stored as text. No audio is retained.</p>
    </Picture>
  );
}

function Decision() {
  return (
    <Picture className={SLOT.middle} above={<><p className="font-heading text-lg font-semibold">Your decision</p><p className="text-sm text-muted-foreground">The evidence stays beside it</p></>}>
      <div className="flex flex-col gap-3 pt-3 text-sm">
        {[["Resume", 86], ["Take-home", 82], ["Assessment", 78], ["AI interview", 79]].map(([stage, score]) => (
          <p key={stage} className="flex justify-between border-b pb-3"><span className="text-muted-foreground">{stage}</span><span className="font-semibold tabular-nums">{score}</span></p>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">AI recommendation: advance. No action is taken until you confirm.</p>
      <div className="relative flex justify-end gap-2 pt-2">
        <Button asChild variant="outline"><span>Stop</span></Button>
        <Button asChild><span>Advance</span></Button>
        <MousePointer2 className="story-pointer absolute right-5 -bottom-4 hidden size-6 fill-foreground text-background" aria-hidden />
      </div>
    </Picture>
  );
}

function Outcome() {
  return (
    <Picture
      className={SLOT.low}
      above={
        <>
          <p className="font-heading text-2xl font-bold">You&apos;ve been shortlisted</p>
          <p className="text-sm">Hi Aarav,</p>
          <p className="text-sm">Thank you for applying for Senior Backend Engineer. We&apos;re glad to tell you that you&apos;ve been shortlisted.</p>
          <p className="mt-auto text-sm font-semibold">What stood out</p>
        </>
      }
    >
      <p className="text-sm">You explained how you kept those payments safe when requests were retried, and what you traded away for it.</p>
      <p className="text-sm font-semibold">Where you could grow</p>
      <p className="text-sm">Say more about how you tested the system under load.</p>
      <p className="border-t pt-4 text-sm text-muted-foreground">Reviewed by the hiring team. Sent to every applicant at the same time.</p>
    </Picture>
  );
}

const STEPS = [
  { title: "The resume is received", body: "One line in a full resume, among everything else the applicant chose to share.", picture: <Resume covered={false} /> },
  { title: "Personal details are removed", body: "Name, email address and phone number are redacted before any model reads the page.", picture: <Resume covered /> },
  { title: "The evidence is scored", body: "Each score is linked to one of your criteria. If the quote is not in the resume, the score is zero.", picture: <Score /> },
  { title: "The interview follows up", body: "The same line prompts a question, and the answer is added to the evidence.", picture: <Interview /> },
  { title: "Your team decides", body: "The AI makes a recommendation. A member of your team decides and records the reason.", picture: <Decision /> },
  { title: "The candidate receives feedback", body: "The same evidence appears as a reason in their outcome.", picture: <Outcome /> },
];

export function Story() {
  return (
    <div className="story">
      <div className="story-pin">
        <ol className="story-steps flex flex-col gap-14">
          <li aria-hidden className="story-progress scene-only"><i /></li>
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="story-step grid items-start gap-6 md:grid-cols-2"
              style={{ "--row": i + 1, "--from": `${(i / STEPS.length) * 100}%`, "--to": `${((i + 1) / STEPS.length) * 100}%` } as CSSProperties}
            >
              <div className="story-text">
                <h3 className="font-heading text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-muted-foreground">{s.body}</p>
              </div>
              <div aria-hidden className={cn("story-frame overflow-hidden panel p-5 sm:px-6", i > 0 && "later")}>{s.picture}</div>
            </li>
          ))}
          <li aria-hidden className="story-traveller scene-only"><div><Line /></div></li>
        </ol>
      </div>
    </div>
  );
}
