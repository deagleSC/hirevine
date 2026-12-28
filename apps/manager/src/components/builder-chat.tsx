import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Paperclip } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationFollow,
  ConversationScrollButton,
} from "@hirevine/ui/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@hirevine/ui/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputHeader,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputController,
} from "@hirevine/ui/ai-elements/prompt-input";
import {
  ChangeCard,
  ChatProgress,
  CopyMessage,
  FileChip,
  FollowUps,
  ReadMore,
  ReplyAnnouncer,
  TryAgain,
} from "@hirevine/ui/blocks/chat";
import { motionDuration } from "@hirevine/ui/lib/motion";
import { authFetch, errorMessage, unwrap } from "@hirevine/web-core";

import { api, auth } from "../api";
import { API_URL } from "../env";
import { changeGroups, type DiffEntry } from "../lib/changes";
import { EXAMPLES } from "../lib/examples";
import { builderFollowUps } from "../lib/follow-ups";
import type { Listing, NodeType } from "../lib/pipeline";
import { FlaggedLines, PublishCard, type FixTarget } from "./listing-checks";

export type Step = { node: string; label: string; status: "running" | "done" | "error" };
type ListingCreated = { listing_id: string; title: string; version: number; flags: number; can_publish: boolean };
type ProposalPart = { proposal_id: string; base_version: number; changes: string[]; diff: DiffEntry[] };
type Attachment = { name: string; text: string; words: number };

export type BuilderMessage = UIMessage<
  never,
  { step: Step; listing: ListingCreated; proposal: ProposalPart; publish: { can_publish: boolean }; attachment: Attachment }
>;
export type Proposal = Schemas["Proposal"];

const fetcher = authFetch(auth);

/** What a file picker offers. The server decides by the file's own bytes. */
const FILE_TYPES = ".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown";
const MAX_FILE = 4 * 1024 * 1024;

const text = (m: BuilderMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
const stepsOf = (m: BuilderMessage) => m.parts.filter((p) => p.type === "data-step").map((p) => p.data);

export type BuilderChatProps = {
  /** Returns the conversation to post to, creating it on first use. */
  threadId: () => Promise<string>;
  /** The listing the conversation is about, once there is one. */
  listing?: Listing;
  initialMessages?: Schemas["UIMessage"][];
  proposals?: Proposal[];
  onApprove?: (proposalId: string) => void;
  onReject?: (proposalId: string) => void;
  onUndo?: (proposalId: string) => void;
  deciding?: string | null;
  /** Something about the last decision to tell the manager, above the composer. */
  notice?: ReactNode;
  /** Called after each reply finishes, with the listing it created if any. */
  onTurnFinished?: (created: ListingCreated | null) => void;
  onStopped?: (threadId: string) => void;
  /** Called with the steps of the reply in progress, and null when there is none. */
  onProgress?: (steps: Step[] | null) => void;
  onPoint?: (stage: NodeType | null) => void;
  onShow?: (stage: NodeType) => void;
  onFix?: (target: FixTarget) => void;
  onPublished?: () => void;
  /** Starting a listing: the composer sits in the middle of the page, with examples and file attachment. */
  start?: boolean;
};

/** Moves an element from where it was to where it is now, when `key` changes. */
function useGlide<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const last = useRef<{ key: unknown; box: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const from = last.current;
    const duration = motionDuration("slow");
    if (from && from.key !== key && duration) {
      el.animate(
        [{ transform: `translate(${from.box.left - box.left}px, ${from.box.top - box.top}px)` }, { transform: "none" }],
        { duration, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      );
    }
    last.current = { key, box };
  });
  return ref;
}

function failure(message: string): { title: string; detail: string; retry: boolean } {
  if (message.includes("ai_budget_reached")) {
    return { title: "The daily AI limit has been reached", detail: "Your listing and this conversation have been saved. The assistant is available again after midnight IST.", retry: false };
  }
  if (message.includes("rate_limited")) {
    return { title: "Too many messages in a short period", detail: "Please wait a minute, then try again.", retry: true };
  }
  if (message.includes("turn_in_progress")) {
    return { title: "The previous reply is still in progress", detail: "Please wait a moment, then try again.", retry: true };
  }
  // The service's own words are plain sentences; anything else (a network error, a page of HTML) isn't for reading.
  const own = /^[A-Z][^{}<>]{8,200}\.$/.test(message) ? message : "Check your connection and try again.";
  return { title: "Your message was not sent", detail: own, retry: true };
}

/** The JD-to-pipeline assistant: AI Elements conversation and composer over the builder's stream. */
export function BuilderChat(props: BuilderChatProps) {
  return (
    <PromptInputProvider>
      <Chat {...props} />
    </PromptInputProvider>
  );
}

function Chat({
  threadId,
  listing,
  initialMessages = [],
  proposals = [],
  onApprove,
  onReject,
  onUndo,
  deciding,
  notice,
  onTurnFinished,
  onStopped,
  onProgress,
  onPoint,
  onShow,
  onFix,
  onPublished,
  start = false,
}: BuilderChatProps) {
  const threadRef = useRef(threadId);
  threadRef.current = threadId;
  const finishedRef = useRef(onTurnFinished);
  finishedRef.current = onTurnFinished;

  const transport = useMemo(
    () =>
      new DefaultChatTransport<BuilderMessage>({
        fetch: fetcher,
        prepareSendMessagesRequest: async ({ messages }) => {
          const id = await threadRef.current();
          const last = messages.at(-1);
          const file = last?.parts.find((p) => p.type === "data-attachment")?.data;
          return {
            api: `${API_URL}/v1/builder/threads/${id}/messages`,
            body: { text: last ? text(last) : "", message_id: last?.id, ...(file ? { attachment: { name: file.name, text: file.text } } : {}) },
          };
        },
      }),
    [],
  );

  const { messages, sendMessage, regenerate, stop, status, error, clearError, setMessages } = useChat<BuilderMessage>({
    transport,
    messages: initialMessages as BuilderMessage[],
    onFinish: ({ message, isAbort, isError, isDisconnect }) => {
      if (isAbort || isError || isDisconnect) return;
      const created = message.parts.find((p) => p.type === "data-listing");
      finishedRef.current?.(created ? created.data : null);
    },
  });
  const working = status === "submitted" || status === "streaming";

  // Messages that arrive after mounting: a reply that was still being written when the page opened.
  const known = useRef(initialMessages.length);
  useEffect(() => {
    if (initialMessages.length > known.current && initialMessages.length > messages.length && !working) {
      setMessages(initialMessages as BuilderMessage[]);
    }
    known.current = initialMessages.length;
  }, [initialMessages, messages.length, working, setMessages]);

  const last = messages.at(-1);
  const progressRef = useRef(onProgress);
  progressRef.current = onProgress;
  useEffect(() => {
    progressRef.current?.(working ? (last?.role === "assistant" ? stepsOf(last) : []) : null);
  }, [working, last]);

  // ---- the composer -------------------------------------------------------------------------------
  const { textInput, attachments } = usePromptInputController();
  const [file, setFile] = useState<{ name: string; read: Attachment | null } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const input = () => textarea.current?.focus();

  // The composer hands over files however they arrive (picked, dropped or pasted); one is read at a time.
  const picked = attachments.files.at(-1);
  const { clear } = attachments;
  const reading = useRef(0);
  useEffect(() => {
    if (!picked) return;
    const turn = ++reading.current;
    const name = picked.filename ?? "File";
    setFileError(null);
    setFile({ name, read: null });
    void (async () => {
      try {
        const blob = await (await fetch(picked.url)).blob();
        clear();
        if (blob.size > MAX_FILE) throw new Error("The file is larger than 4 MB.");
        const doc = await unwrap(api.POST("/v1/builder/documents", {
          body: blob as unknown as string,
          bodySerializer: (b: unknown) => b as Blob,
          headers: { "Content-Type": "application/octet-stream" },
        }));
        if (turn === reading.current) setFile({ name, read: { name, ...doc } });
      } catch (err) {
        if (turn !== reading.current) return;
        const said = [errorMessage(err), (err as { detail?: string }).detail].filter((t): t is string => !!t);
        setFile(null);
        setFileError(said.map((t) => (/[.!?]$/.test(t) ? t : `${t}.`)).join(" "));
      }
    })();
  }, [picked, clear]);

  const send = (words: string) => {
    const said = words.trim();
    if (error) clearError();
    const parts: BuilderMessage["parts"] = [];
    if (file?.read) parts.push({ type: "data-attachment", data: file.read });
    if (said) parts.push({ type: "text", text: said });
    setFile(null);
    setFileError(null);
    void sendMessage({ role: "user", parts });
  };
  const retry = () => {
    clearError();
    void regenerate();
    input();
  };
  const halt = useCallback(() => {
    void stop();
    textarea.current?.focus();
    // The connection closing isn't always seen by the server, so say it too.
    void threadRef.current().then(async (id) => {
      await api.POST("/v1/builder/threads/{thread_id}/stop", { params: { path: { thread_id: id } } });
      onStopped?.(id);
    }).catch(() => undefined);
  }, [stop, onStopped]);

  // ---- what each message shows --------------------------------------------------------------------
  const empty = messages.length === 0;
  const hero = start && empty;
  const composer = useGlide<HTMLDivElement>(hero);
  const byId = useMemo(() => Object.fromEntries(proposals.map((p) => [p.id, p])), [proposals]);
  const asked = messages.filter((m) => m.role === "user").map(text);
  const pending = proposals.some((p) => p.status === "pending");
  // A message without a reply: stopped, lost on the way, or left over from an earlier visit.
  const unanswered = !working && !error && !!last && (last.role === "user" || !text(last));
  const trouble = error ? failure(error.message) : null;
  const flags = listing?.policy.open.length ?? 0;
  const latest = (type: string) => messages.filter((m) => m.parts.some((p) => p.type === type)).at(-1)?.id;
  const publishAt = listing?.status === "draft" ? latest("data-publish") : undefined;
  const flagsAt = flags ? (publishAt ?? latest("data-listing")) : undefined;
  const followUps = working || unanswered || error || pending || !listing || last?.role !== "assistant" ? [] : builderFollowUps(listing, asked);

  return (
    <div className={hero ? "flex min-h-0 flex-1 flex-col justify-center overflow-y-auto" : "flex min-h-0 flex-1 flex-col"}>
      {hero ? (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-1.5 px-4 pb-5 text-center">
          <h2 className="type-page">Create a listing</h2>
          <p className="text-muted-foreground">Paste or attach a job description to generate a listing and a hiring pipeline that you can edit.</p>
        </div>
      ) : (
        <Conversation className="min-h-0" aria-live="off" aria-label="Conversation">
          <ConversationContent className="mx-auto w-full max-w-3xl gap-6">
            {empty ? (
              <ConversationEmptyState title="Request a change" description="For example, “Set the assessment to 45 minutes” or “Remove the take-home assignment”." />
            ) : null}
            {messages.map((m) => {
              const live = working && m.id === last?.id;
              const words = text(m);
              if (m.role === "user") {
                const attached = m.parts.find((p) => p.type === "data-attachment")?.data;
                return (
                  <Message key={m.id} from="user">
                    <MessageContent>
                      {attached ? <FileChip name={attached.name} detail={`${attached.words} words`} /> : null}
                      {attached ? <ReadMore className="text-muted-foreground">{attached.text}</ReadMore> : null}
                      {words ? <ReadMore>{words}</ReadMore> : null}
                    </MessageContent>
                  </Message>
                );
              }
              return (
                <Message key={m.id} from="assistant">
                  <MessageContent className="w-full">
                    <ChatProgress steps={stepsOf(m).map((s) => ({ id: s.node, label: s.label, status: s.status }))} working={live && !words} />
                    {m.parts.map((p, i) => {
                      if (p.type === "text") return <MessageResponse key={i}>{p.text}</MessageResponse>;
                      if (p.type === "data-proposal") {
                        const proposal = byId[p.data.proposal_id];
                        const id = p.data.proposal_id;
                        return (
                          <ChangeCard
                            key={i}
                            groups={changeGroups(p.data.diff, listing?.pipeline.definition)}
                            status={proposal?.status ?? "pending"}
                            busy={deciding === id || (live && !proposal)}
                            onApply={() => onApprove?.(id)}
                            onDiscard={() => onReject?.(id)}
                            onUndo={proposal?.applied_version && proposal.applied_version === listing?.current_version ? () => onUndo?.(id) : undefined}
                            onPoint={(s) => onPoint?.(s as NodeType | null)}
                            onShow={onShow ? (s) => onShow(s as NodeType) : undefined}
                          />
                        );
                      }
                      return null;
                    })}
                    {listing && m.id === publishAt ? <PublishCard listing={listing} onFix={(t) => onFix?.(t)} onPublished={() => onPublished?.()} /> : null}
                    {listing && m.id === flagsAt ? (
                      <FlaggedLines listing={listing} testId="chat-flag" onEdit={(f) => onFix?.(f.field === "title" ? "title" : f.field === "description" ? "description" : "flags")} />
                    ) : null}
                    {words && !live ? <CopyMessage text={words} /> : null}
                  </MessageContent>
                </Message>
              );
            })}
            {working && last?.role === "user" ? <ChatProgress steps={[{ id: "wait", label: "Reading your message", status: "running" }]} working /> : null}
            {trouble ? (
              <TryAgain title={trouble.title} onRetry={trouble.retry ? retry : undefined}>{trouble.detail}</TryAgain>
            ) : unanswered ? (
              <TryAgain stopped title={last.role === "user" ? "This message has not been answered" : "Response stopped"} onRetry={retry} />
            ) : null}
            <FollowUps items={followUps} onPick={(s) => { send(s); input(); }} label="Suggested next steps" />
          </ConversationContent>
          <ConversationFollow turn={asked.length} />
          <ConversationScrollButton />
        </Conversation>
      )}
      <ReplyAnnouncer working={working} text={last?.role === "assistant" ? text(last) : ""} />
      <div ref={composer} className={hero ? "mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 pb-[12vh]" : "mx-auto flex w-full max-w-3xl flex-col gap-2 p-4 pt-0"}>
        {notice}
        <PromptInput
          accept={start ? FILE_TYPES : undefined}
          globalDrop={start}
          onSubmit={({ text: words }) => {
            // Throwing keeps what was typed: there's a reply on its way, or a file still being read.
            if (working || (file && !file.read) || (!words.trim() && !file?.read)) throw new Error("not ready");
            send(words);
          }}
        >
          {file ? (
            <PromptInputHeader>
              <FileChip
                name={file.name}
                detail={file.read ? `${file.read.words} words` : "Reading…"}
                busy={!file.read}
                onRemove={() => { reading.current++; setFile(null); input(); }}
              />
            </PromptInputHeader>
          ) : null}
          <PromptInputBody>
            <PromptInputTextarea
              ref={textarea}
              autoFocus={hero}
              className={hero ? "min-h-28" : undefined}
              placeholder={file ? "Add further details, or send…" : hero ? "Paste the job description…" : start ? "Paste the job description, or respond above…" : "Request a change, such as “remove the take-home assignment”…"}
              aria-label="Message the assistant"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              {start ? (
                <PromptInputButton onClick={attachments.openFileDialog} disabled={working}>
                  <Paperclip className="size-4" aria-hidden /> Attach a PDF or Word file
                </PromptInputButton>
              ) : null}
            </PromptInputTools>
            <PromptInputSubmit status={working ? status : "ready"} onStop={halt} />
          </PromptInputFooter>
        </PromptInput>
        {fileError ? <p role="alert" className="text-sm text-destructive">{fileError}</p> : null}
        {hero ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-muted-foreground">Start from an example:</span>
            <FollowUps
              className="justify-center"
              label="Example job descriptions"
              items={EXAMPLES.map((e) => e.title)}
              onPick={(title) => {
                textInput.setInput(EXAMPLES.find((e) => e.title === title)!.text);
                input();
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
