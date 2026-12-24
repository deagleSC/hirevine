import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Copy,
  FileText,
  Loader,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { MessageAction, MessageActions } from "@hirevine/ui/ai-elements/message";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { cn } from "@hirevine/ui/lib/utils";

// The parts every Hirevine chat is made of, on top of AI Elements' conversation, message and composer.

/** Text someone sent, cut to four lines when it's longer. All of it stays in the page, so it can still be
 *  copied, searched and read by a screen reader. */
export function ReadMore({ children, className }: { children: string; className?: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, [children, open]);
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <p ref={ref} id={id} className={cn("max-w-full break-words whitespace-pre-wrap", !open && "line-clamp-4", className)}>
        {children}
      </p>
      {long ? (
        <Button type="button" variant="link" size="sm" className="h-6 px-0 font-semibold text-foreground" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {open ? "Read less" : "Read more"}
        </Button>
      ) : null}
    </div>
  );
}

/** A file sent with a message, or waiting to be. */
export function FileChip({ name, detail, busy = false, onRemove }: { name: string; detail?: string; busy?: boolean; onRemove?: () => void }) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-2 self-start rounded-md border bg-background px-2 py-1 text-xs text-foreground">
      {busy ? <Loader className="size-3.5 shrink-0 animate-spin" aria-hidden /> : <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
      <span className="truncate font-medium">{name}</span>
      {detail ? <span className="shrink-0 text-muted-foreground">{detail}</span> : null}
      {onRemove ? (
        <Button type="button" variant="ghost" size="icon-sm" className="-my-1 -mr-1 size-6" aria-label={`Remove ${name}`} onClick={onRemove}>
          <X aria-hidden />
        </Button>
      ) : null}
    </span>
  );
}

export type ChatStep = { id: string; label: string; status: "running" | "done" | "error" };

/** What the assistant is doing: one live line while it works, folded to "5 checks done" afterwards. */
export function ChatProgress({ steps, working }: { steps: ChatStep[]; working: boolean }) {
  if (!steps.length) return null;
  const now = steps.filter((s) => s.status === "running").at(-1) ?? steps.at(-1)!;
  if (working) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader className="size-4 animate-spin" aria-hidden /> {now.label}
      </p>
    );
  }
  const done = steps.filter((s) => s.status === "done").length;
  const failed = steps.some((s) => s.status === "error");
  return (
    <Collapsible className="flex flex-col gap-1 text-xs text-muted-foreground">
      <CollapsibleTrigger className="group/steps flex min-h-6 items-center gap-1.5 self-start rounded-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {failed ? <CircleAlert className="size-3.5 text-destructive" aria-hidden /> : <Check className="size-3.5 text-success-foreground" aria-hidden />}
        {done} {done === 1 ? "check" : "checks"} done
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]/steps:rotate-180" aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col gap-1 pb-1" aria-label="What the assistant did">
          {steps.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              {s.status === "done" ? <Check className="size-3.5 text-success-foreground" aria-hidden /> : null}
              {s.status === "running" ? <CircleDashed className="size-3.5" aria-hidden /> : null}
              {s.status === "error" ? <CircleAlert className="size-3.5 text-destructive" aria-hidden /> : null}
              {s.label}
              {s.status === "done" ? null : <span className="sr-only">{s.status === "running" ? "(not finished)" : "(failed)"}</span>}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Under an assistant message: copy its text. */
export function CopyMessage({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);
  return (
    <MessageActions className="-ml-2">
      <MessageAction
        tooltip={copied ? "Copied" : "Copy"}
        className="text-muted-foreground"
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => undefined)}
      >
        {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      </MessageAction>
      <span role="status" className="sr-only">{copied ? "Copied" : ""}</span>
    </MessageActions>
  );
}

/** What to ask next. */
export function FollowUps({ items, onPick, label = "Suggestions", className }: { items: string[]; onPick: (text: string) => void; label?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)} role="group" aria-label={label}>
      {items.map((s) => (
        <Button key={s} type="button" size="sm" variant="outline" className="h-auto min-h-8 rounded-full text-left whitespace-normal" onClick={() => onPick(s)}>
          {s}
        </Button>
      ))}
    </div>
  );
}

/** Under a message that got no reply. The message itself stays, so trying again sends the same words. */
export function TryAgain({ title, children, onRetry, stopped = false }: { title: string; children?: ReactNode; onRetry?: () => void; stopped?: boolean }) {
  return (
    <div role={stopped ? "status" : "alert"} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <p className="flex min-w-0 flex-1 basis-56 items-start gap-2">
        {stopped ? <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
        <span>
          <span className="font-medium">{title}</span>
          {children ? <span className="block text-muted-foreground">{children}</span> : null}
        </span>
      </p>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          <RotateCcw aria-hidden /> Try again
        </Button>
      ) : null}
    </div>
  );
}

/** Reads a reply out once, when it's finished. The message list itself stays silent while words arrive. */
export function ReplyAnnouncer({ text, working }: { text: string; working: boolean }) {
  const [said, setSaid] = useState("");
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !working) setSaid(text);
    if (working) setSaid("");
    was.current = working;
  }, [working, text]);
  return <p role="status" className="sr-only">{said}</p>;
}

/** A card inside a reply: something to act on. */
export function ChatCard({ icon, title, badge, children, footer, className, ...props }: {
  icon?: ReactNode; title: ReactNode; badge?: ReactNode; children?: ReactNode; footer?: ReactNode; className?: string; "data-testid"?: string;
}) {
  return (
    <section className={cn("flex w-full flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground", className)} {...props}>
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {icon}
        <h2 className="min-w-0">{title}</h2>
        {badge ? <span className="ml-auto">{badge}</span> : null}
      </div>
      {children}
      {footer ? <div className="flex flex-wrap items-center gap-2">{footer}</div> : null}
    </section>
  );
}

/** One changed value. Without `before` it was added; without `after` it goes. */
export type ChangeLine = { label?: string; before?: string; after?: string };
export type ChangeGroup = { id: string; label: string; lines: ChangeLine[] };
export type ChangeStatus = "pending" | "approved" | "applied" | "undone" | "rejected" | "superseded" | "failed";

const CHANGE_STATUS: Record<Exclude<ChangeStatus, "pending">, { label: string; variant: "success" | "outline" | "warning" }> = {
  applied: { label: "Applied", variant: "success" },
  approved: { label: "Applying", variant: "outline" },
  undone: { label: "Undone", variant: "outline" },
  rejected: { label: "Discarded", variant: "outline" },
  superseded: { label: "Replaced by a newer suggestion", variant: "outline" },
  failed: { label: "Couldn't apply", variant: "warning" },
};

function Change({ before, after }: Pick<ChangeLine, "before" | "after">) {
  return (
    <span className="min-w-0 break-words">
      {before !== undefined ? (
        <del className="text-muted-foreground decoration-muted-foreground">
          <span className="sr-only">Was </span>
          {before}
        </del>
      ) : null}
      {before !== undefined && after !== undefined ? <span className="px-1.5 text-muted-foreground" aria-hidden>→</span> : null}
      {after !== undefined ? (
        <ins className="font-medium no-underline">
          <span className="sr-only">{before !== undefined ? ", now " : "Adds "}</span>
          {after}
        </ins>
      ) : null}
    </span>
  );
}

/** A change the AI suggests, before anything is changed: the old value struck through beside the new one, one
 *  group per stage. Pointing at a group (or moving focus to it) points at the same stage on the canvas. */
export function ChangeCard({ groups, status, busy = false, onApply, onDiscard, onUndo, onPoint, onShow }: {
  groups: ChangeGroup[];
  status: ChangeStatus;
  busy?: boolean;
  onApply?: () => void;
  onDiscard?: () => void;
  /** Left out once something else changed after it. */
  onUndo?: () => void;
  onPoint?: (stage: string | null) => void;
  onShow?: (stage: string) => void;
}) {
  const count = groups.reduce((n, g) => n + g.lines.length, 0);
  const closed = status === "pending" ? null : CHANGE_STATUS[status];
  return (
    <ChatCard
      data-testid="proposal"
      icon={<Sparkles className="size-4 text-violet-foreground" aria-hidden />}
      title={count === 1 ? "Suggested change" : "Suggested changes"}
      badge={closed ? <Badge variant={closed.variant}>{closed.label}</Badge> : null}
      footer={
        status === "pending" ? (
          <>
            <Button size="sm" onClick={onApply} disabled={busy}>
              {busy ? <Loader className="animate-spin" aria-hidden /> : null} {count > 1 ? `Apply ${count} changes` : "Apply"}
            </Button>
            <Button size="sm" variant="ghost" onClick={onDiscard} disabled={busy}>
              Discard
            </Button>
          </>
        ) : status === "applied" && onUndo ? (
          <Button size="sm" variant="outline" onClick={onUndo} disabled={busy}>
            {busy ? <Loader className="animate-spin" aria-hidden /> : <Undo2 aria-hidden />} Undo
          </Button>
        ) : null
      }
    >
      <div className={cn("flex flex-col gap-1", ["undone", "rejected", "superseded"].includes(status) && "opacity-70")}>
        {groups.map((g) => (
          <div
            key={g.id}
            className="-mx-1 flex flex-col gap-1 rounded-md px-1 py-1.5 transition-colors hover:bg-muted"
            onMouseEnter={() => onPoint?.(g.id)}
            onMouseLeave={() => onPoint?.(null)}
            onFocus={() => onPoint?.(g.id)}
            onBlur={() => onPoint?.(null)}
          >
            {onShow ? (
              <button
                type="button"
                onClick={() => onShow(g.id)}
                aria-label={`${g.label}: show it on the pipeline`}
                className="self-start rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {g.label}
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">{g.label}</p>
            )}
            <ul className="flex flex-col gap-1 text-sm">
              {g.lines.map((l, i) => (
                <li key={i} className="flex flex-wrap gap-x-2">
                  {l.label ? <span>{l.label}</span> : null}
                  <Change before={l.before} after={l.after} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </ChatCard>
  );
}

/** A line of the job description that can screen people out, with the edit that fixes it. */
export function FlaggedLine({ category, where, line, fix, reason, busy = false, onUse, onKeep, onEdit, ...props }: {
  category: string;
  where: string;
  line: string;
  /** The suggested wording: `after` is empty when the line should just go. */
  fix?: { before: string; after: string } | null;
  reason: string;
  busy?: boolean;
  onUse?: () => void;
  onKeep: () => void;
  onEdit?: () => void;
  "data-testid"?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm" {...props}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="warning">{category}</Badge>
        <span className="text-muted-foreground">{where}</span>
      </div>
      {fix ? (
        <p className="leading-relaxed">
          <Change before={fix.before} after={fix.after || undefined} />
          {fix.after ? null : <span className="ml-2 text-muted-foreground">Take this line out</span>}
        </p>
      ) : (
        <p>“{line}”</p>
      )}
      <p className="text-muted-foreground">{reason}</p>
      <div className="flex flex-wrap gap-2">
        {fix && onUse ? (
          <Button type="button" size="sm" variant="outline" onClick={onUse} disabled={busy}>
            {busy ? <Loader className="animate-spin" aria-hidden /> : null} Use suggestion
          </Button>
        ) : null}
        {!fix && onEdit ? (
          <Button type="button" size="sm" variant="outline" onClick={onEdit}>
            Edit it
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={onKeep} disabled={busy}>
          Keep with a reason
        </Button>
      </div>
    </div>
  );
}

export type ChecklistItem = { id: string; label: string; done: boolean; action?: { label: string; onClick: () => void } };

/** What's ready and what isn't, each open item with the button that takes you to its fix. */
export function Checklist({ items }: { items: ChecklistItem[] }) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {items.map((i) => (
        <li key={i.id} className="flex min-h-8 items-center gap-2">
          {i.done ? <CircleCheck className="size-4 shrink-0 text-success-foreground" aria-hidden /> : <CircleDashed className="size-4 shrink-0 text-warning-foreground" aria-hidden />}
          <span className="min-w-0 flex-1">
            {i.label}
            <span className="sr-only">{i.done ? " (ready)" : " (to do)"}</span>
          </span>
          {!i.done && i.action ? (
            <Button type="button" size="sm" variant="outline" onClick={i.action.onClick}>
              {i.action.label}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
