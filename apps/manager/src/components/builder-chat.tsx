import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Check, CircleAlert, Loader, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import type { Schemas } from "@hirevine/api-client";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@hirevine/ui/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@hirevine/ui/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@hirevine/ui/ai-elements/prompt-input";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Note } from "@hirevine/ui/blocks/note";
import { authFetch } from "@hirevine/web-core";

import { auth } from "../api";
import { API_URL } from "../env";

type Step = { node: string; label: string; status: "running" | "done" | "error" };
type ListingCreated = { listing_id: string; title: string; version: number; flags: number; can_publish: boolean };
type ProposalPart = { proposal_id: string; base_version: number; changes: string[]; diff: { node?: string }[] };

export type BuilderMessage = UIMessage<never, { step: Step; listing: ListingCreated; proposal: ProposalPart; publish: { can_publish: boolean } }>;
export type ProposalStatus = Schemas["Proposal"]["status"];

const fetcher = authFetch(auth);

export type BuilderChatProps = {
  /** Returns the conversation to post to, creating it on first use. */
  threadId: () => Promise<string>;
  initialMessages?: Schemas["UIMessage"][];
  proposals?: Record<string, ProposalStatus>;
  onApprove?: (proposalId: string) => void;
  onReject?: (proposalId: string) => void;
  deciding?: string | null;
  /** Called after each reply finishes, with the listing it created if any. */
  onTurnFinished?: (created: ListingCreated | null) => void;
  /** The manager approved the draft in chat ("looks good to me"): do what the Publish button does. */
  onPublish?: () => void;
  placeholder?: string;
  empty?: { title: string; description: string };
};

function Steps({ steps }: { steps: Step[] }) {
  if (!steps.length) return null;
  return (
    <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label="What the assistant did">
      {steps.map((s) => (
        <li key={s.node} className="flex items-center gap-1.5">
          {s.status === "running" ? <Loader className="size-3.5 animate-spin" aria-hidden /> : null}
          {s.status === "done" ? <Check className="size-3.5 text-success-foreground" aria-hidden /> : null}
          {s.status === "error" ? <CircleAlert className="size-3.5 text-destructive" aria-hidden /> : null}
          <span>{s.label}</span>
          <span className="sr-only">{s.status === "running" ? "(in progress)" : s.status === "done" ? "(done)" : "(failed)"}</span>
        </li>
      ))}
    </ul>
  );
}

const STATUS_COPY: Partial<Record<ProposalStatus, { label: string; variant: "success" | "outline" | "warning" }>> = {
  applied: { label: "Applied", variant: "success" },
  approved: { label: "Applying", variant: "outline" },
  rejected: { label: "Discarded", variant: "outline" },
  superseded: { label: "Replaced by a newer suggestion", variant: "outline" },
  failed: { label: "Couldn't apply", variant: "warning" },
};

function ProposalCard({ part, status, onApprove, onReject, busy }: {
  part: ProposalPart; status: ProposalStatus; onApprove?: () => void; onReject?: () => void; busy: boolean;
}) {
  const closed = STATUS_COPY[status];
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="proposal">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Sparkles className="size-4 text-violet-foreground" aria-hidden /> Suggested change
        {closed ? <Badge variant={closed.variant} className="ml-auto">{closed.label}</Badge> : null}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {part.changes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={onApprove} disabled={busy}>
            {busy ? <Loader className="animate-spin" aria-hidden /> : null} Apply
          </Button>
          <Button size="sm" variant="ghost" onClick={onReject} disabled={busy}>
            Discard
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The JD-to-pipeline assistant: AI Elements conversation and composer over the builder's stream. */
export function BuilderChat({
  threadId,
  initialMessages = [],
  proposals = {},
  onApprove,
  onReject,
  deciding,
  onTurnFinished,
  onPublish,
  placeholder = "Paste a job description or ask for a change…",
  empty = { title: "Start with the job description", description: "Paste it here and Hirevine drafts the listing and a five-step pipeline." },
}: BuilderChatProps) {
  const threadRef = useRef(threadId);
  threadRef.current = threadId;
  const finishedRef = useRef(onTurnFinished);
  finishedRef.current = onTurnFinished;
  const publishRef = useRef(onPublish);
  publishRef.current = onPublish;

  const transport = useMemo(
    () =>
      new DefaultChatTransport<BuilderMessage>({
        fetch: fetcher,
        prepareSendMessagesRequest: async ({ messages }) => {
          const id = await threadRef.current();
          const last = messages[messages.length - 1];
          const text = last?.parts.map((p) => (p.type === "text" ? p.text : "")).join("") ?? "";
          return { api: `${API_URL}/v1/builder/threads/${id}/messages`, body: { text, message_id: last?.id } };
        },
      }),
    [],
  );

  const { messages, sendMessage, status, error, clearError, setMessages } = useChat<BuilderMessage>({
    transport,
    messages: initialMessages as BuilderMessage[],
    onFinish: ({ message }) => {
      const created = message.parts.find((p) => p.type === "data-listing");
      finishedRef.current?.(created ? created.data : null);
      if (message.parts.some((p) => p.type === "data-publish")) publishRef.current?.();
    },
  });

  // A thread loaded after mount (the editor opens its conversation asynchronously).
  const seeded = useRef(initialMessages.length > 0);
  useEffect(() => {
    if (!seeded.current && initialMessages.length) {
      seeded.current = true;
      setMessages(initialMessages as BuilderMessage[]);
    }
  }, [initialMessages, setMessages]);

  const working = status === "submitted" || status === "streaming";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState icon={<Sparkles className="size-8" aria-hidden />} title={empty.title} description={empty.description} />
          ) : null}
          {messages.map((m) => {
            const steps = m.parts.filter((p) => p.type === "data-step").map((p) => p.data);
            return (
              <Message key={m.id} from={m.role}>
                <MessageContent>
                  {m.role === "assistant" ? <Steps steps={steps} /> : null}
                  {m.parts.map((p, i) => {
                    if (p.type === "text") {
                      return m.role === "user" ? (
                        <p key={i} className="whitespace-pre-wrap">{p.text}</p>
                      ) : (
                        <MessageResponse key={i}>{p.text}</MessageResponse>
                      );
                    }
                    if (p.type === "data-proposal") {
                      const pid = p.data.proposal_id;
                      return (
                        <ProposalCard key={i} part={p.data} status={proposals[pid] ?? "pending"} busy={deciding === pid}
                          onApprove={() => onApprove?.(pid)} onReject={() => onReject?.(pid)} />
                      );
                    }
                    return null;
                  })}
                </MessageContent>
              </Message>
            );
          })}
          {status === "submitted" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader className="size-4 animate-spin" aria-hidden /> Thinking
            </p>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="flex flex-col gap-2 p-4 pt-0">
        {error ? (
          <Note
            tone={error.message.includes("ai_budget_reached") ? "warning" : "danger"}
            title={error.message.includes("ai_budget_reached") ? "Hirevine's AI has reached today's limit" : "That message didn't go through"}
          >
            {error.message.includes("ai_budget_reached")
              ? "Your listing and this conversation are saved. The assistant is back after midnight IST."
              : error.message.includes("rate_limited")
                ? "That's a lot of messages in a short time. Wait a minute, then send it again."
                : error.message.includes("turn_in_progress")
                  ? "Wait for the current reply to finish, then send it again."
                  : "Check your connection and send it again."}{" "}
            <button type="button" className="text-link underline-offset-2 hover:underline" onClick={clearError}>
              Dismiss
            </button>
          </Note>
        ) : null}
        <PromptInput
          onSubmit={({ text }) => {
            if (!text.trim() || working) return;
            void sendMessage({ text });
          }}
        >
          <PromptInputBody>
            <PromptInputTextarea placeholder={placeholder} aria-label="Message the assistant" />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit status={status} disabled={working} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
