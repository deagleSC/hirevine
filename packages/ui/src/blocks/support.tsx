import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck, Clock, Reply, StickyNote } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";
import { cn } from "@hirevine/ui/lib/utils";

import { Note } from "./note";
import { TimeAgo } from "./time-ago";

export const SUPPORT_TOPICS = {
  account: "Signing in or my account",
  listings: "Listings and plan limits",
  application: "An application or a stage",
  problem: "Something isn't working",
  data: "My data and privacy",
  other: "Something else",
} as const;
export type SupportTopic = keyof typeof SUPPORT_TOPICS;
export type SupportStatus = "open" | "answered" | "resolved";

/** The topic in a link such as `/support?topic=listings`, when it is one we have. */
export const supportTopic = (value: unknown): SupportTopic | undefined =>
  typeof value === "string" && Object.hasOwn(SUPPORT_TOPICS, value) ? (value as SupportTopic) : undefined;

export const SUPPORT_MESSAGE_MAX = 4000;

const STATUS = {
  open: { label: "Open", variant: "info", icon: Clock },
  answered: { label: "Answered", variant: "success", icon: Reply },
  resolved: { label: "Resolved", variant: "secondary", icon: CircleCheck },
} as const;

/** Where a support request stands: open waits on Hirevine, answered waits on the person, resolved is closed. On
 *  Hirevine's own side an open one is work waiting, so it's amber there. */
export function SupportStatusBadge({ status, ours = false }: { status: SupportStatus; ours?: boolean }) {
  const { label, variant, icon: Icon } = STATUS[status];
  return (
    <Badge variant={ours && status === "open" ? "warning" : variant}>
      <Icon aria-hidden /> {label}
    </Badge>
  );
}

const requestSchema = z.object({
  topic: z.enum(Object.keys(SUPPORT_TOPICS) as [SupportTopic, ...SupportTopic[]], { error: "Choose what it's about" }),
  message: z.string().trim().min(1, "Write your message").max(SUPPORT_MESSAGE_MAX, `Use at most ${SUPPORT_MESSAGE_MAX} characters`),
});
const contactSchema = requestSchema.extend({
  name: z.string().trim().min(1, "Enter your name").max(120, "Use at most 120 characters"),
  email: z.string().trim().email("Enter a valid email address").max(254, "Use at most 254 characters"),
});
export type SupportFormValues = z.infer<typeof contactSchema>;

/** Asks Hirevine something. Signed-in people pick a topic and write; `withContact` also asks a visitor who they are.
 *  `onSubmit` resolves to true once it's sent, which clears the form; what was typed is kept when it fails. */
export function SupportForm({ topics = Object.keys(SUPPORT_TOPICS) as SupportTopic[], topic, withContact = false, error, onSubmit }: {
  /** The topics that fit this app. */
  topics?: SupportTopic[];
  /** Chosen already, such as from a link. */
  topic?: SupportTopic;
  withContact?: boolean;
  error?: string | null;
  onSubmit: (values: SupportFormValues) => Promise<boolean>;
}) {
  const id = useId();
  const { register, control, handleSubmit, reset, formState } = useForm<SupportFormValues>({
    resolver: zodResolver(withContact ? contactSchema : requestSchema) as never,
    defaultValues: { name: "", email: "", message: "", topic },
  });
  const { errors, isSubmitting } = formState;
  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (v) => {
        if (await onSubmit(v)) reset({ name: "", email: "", message: "", topic: undefined });
      })}
    >
      <FieldGroup>
        {withContact ? (
          <>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor={`${id}-name`}>Your name</FieldLabel>
              <Input id={`${id}-name`} autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
              <Input id={`${id}-email`} type="email" autoComplete="email" inputMode="email" aria-invalid={!!errors.email} {...register("email")} />
              <FieldDescription>We reply to this address. If you have an account, use its email.</FieldDescription>
              <FieldError errors={[errors.email]} />
            </Field>
          </>
        ) : null}
        <Field data-invalid={!!errors.topic}>
          <FieldLabel htmlFor={`${id}-topic`}>What is it about?</FieldLabel>
          <Controller
            control={control}
            name="topic"
            render={({ field }) => (
              <Select value={field.value ?? ""} onValueChange={field.onChange}>
                <SelectTrigger id={`${id}-topic`} ref={field.ref} onBlur={field.onBlur} aria-invalid={!!errors.topic}>
                  <SelectValue placeholder="Choose a topic" />
                </SelectTrigger>
                <SelectContent>
                  {topics.map((t) => (
                    <SelectItem key={t} value={t}>
                      {SUPPORT_TOPICS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.topic]} />
        </Field>
        <Field data-invalid={!!errors.message}>
          <FieldLabel htmlFor={`${id}-message`}>Message</FieldLabel>
          <Textarea id={`${id}-message`} rows={6} className="min-h-36" maxLength={SUPPORT_MESSAGE_MAX} aria-invalid={!!errors.message} {...register("message")} />
          <FieldDescription>Say what you were doing and what happened. Leave out passwords.</FieldDescription>
          <FieldError errors={[errors.message]} />
        </Field>
        {error ? <Note tone="danger" title={error} /> : null}
        <Button type="submit" className="self-start max-md:h-11 max-md:w-full" disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          Send message
        </Button>
      </FieldGroup>
    </form>
  );
}

export interface SupportThreadMessage {
  id: string;
  /** "You", "Hirevine support", or a name. */
  author: string;
  body: string;
  created_at: string;
  /** Written by the reader's side, which gets the neutral bubble. */
  mine?: boolean;
  /** An admin's note, which the person never sees. */
  note?: boolean;
}

/** The conversation on a support request, oldest first. Messages are plain text, shown as they were typed. */
export function SupportThread({ messages, now }: { messages: SupportThreadMessage[]; now?: number }) {
  return (
    <ol aria-label="Messages" className="flex flex-col gap-4">
      {messages.map((m) => (
        <li
          key={m.id}
          className={cn(
            "w-11/12 rounded-xl p-4",
            m.mine && !m.note && "ml-auto bg-secondary text-secondary-foreground shadow-raised-sm",
            m.note && "ml-auto border border-dashed",
            !m.mine && !m.note && "bg-card shadow-raised-sm",
          )}
        >
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="min-w-0 font-medium break-words">{m.author}</span>
            {m.note ? (
              <Badge variant="outline">
                <StickyNote aria-hidden /> Note, only admins see it
              </Badge>
            ) : null}
            <TimeAgo at={m.created_at} now={now} className={cn("text-xs", m.mine && !m.note ? "text-secondary-foreground" : "text-muted-foreground")} />
          </div>
          <p className="text-sm/relaxed break-words whitespace-pre-wrap">{m.body}</p>
        </li>
      ))}
    </ol>
  );
}

export interface SupportSend {
  label: string;
  /** Resolves to true once it's saved, which clears the box. */
  onSend: (text: string) => Promise<boolean>;
}

/** The box under a support conversation. The first action is the main one. */
export function SupportComposer({ label, hint, actions, error, extra }: {
  label: string;
  hint?: string;
  actions: SupportSend[];
  error?: string | null;
  /** Beside the buttons, given what is typed: a link that opens an email. */
  extra?: (text: string) => ReactNode;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const empty = !text.trim();
  const send = async (a: SupportSend) => {
    setBusy(a.label);
    if (await a.onSend(text.trim())) setText("");
    setBusy(null);
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (actions[0] && !empty && !busy) void send(actions[0]);
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Textarea id={id} rows={5} className="min-h-28" maxLength={SUPPORT_MESSAGE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      </Field>
      {error ? <Note tone="danger" title={error} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a, i) => (
          <Button
            key={a.label}
            type={i ? "button" : "submit"}
            variant={i ? "outline" : "default"}
            className="max-md:h-11"
            disabled={empty || !!busy}
            onClick={i ? () => void send(a) : undefined}
          >
            {busy === a.label ? <Spinner /> : null}
            {a.label}
          </Button>
        ))}
        {extra?.(text.trim())}
      </div>
    </form>
  );
}
