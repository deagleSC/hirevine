import { Chat, useChat } from "@ai-sdk/react";
import { Link } from "@tanstack/react-router";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Sparkles } from "lucide-react";
import { useRef, type ComponentProps } from "react";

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
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@hirevine/ui/ai-elements/prompt-input";
import { ChatProgress, CopyMessage, FollowUps, ReadMore, ReplyAnnouncer, TryAgain } from "@hirevine/ui/blocks/chat";
import { authFetch } from "@hirevine/web-core";

import { auth } from "../api";
import { API_URL } from "../env";
import { answerParts } from "../lib/answers";
import { usePeople, useSummary } from "../lib/candidates";
import { chats } from "../lib/chats";
import { candidateFollowUps } from "../lib/follow-ups";
import { CandidateRows } from "./candidate-rows";

const fetcher = authFetch(auth);

const text = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

/** Links in answers: candidates' pages open in the app, anything else in a new tab. */
function AnswerLink({ href = "", children, node: _node, ...rest }: ComponentProps<"a"> & { node?: unknown }) {
  if (href.startsWith("/")) {
    return (
      <Link to={href} className="font-medium text-link hover:opacity-80">
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-link" {...rest}>
      {children}
    </a>
  );
}

function chatFor(listingId: string, owner: string): Chat<UIMessage> {
  const key = `${owner}:${listingId}`;
  let chat = chats.get(key);
  if (!chat) {
    chat = new Chat<UIMessage>({
      transport: new DefaultChatTransport<UIMessage>({
        fetch: fetcher,
        prepareSendMessagesRequest: ({ messages }) => {
          const last = messages[messages.length - 1];
          // Nothing is stored on the server: earlier turns go with each question.
          const history = messages.slice(0, -1).slice(-12).map((m) => ({ role: m.role as "user" | "assistant", text: text(m) }));
          return { api: `${API_URL}/v1/builder/listings/${listingId}/ask`, body: { text: last ? text(last) : "", history } };
        },
      }),
    });
    chats.set(key, chat);
  }
  return chat;
}

function failure(message: string): { title: string; detail: string; retry: boolean } {
  if (message.includes("ai_budget_reached")) {
    return { title: "The daily AI limit has been reached", detail: "The assistant is available again after midnight IST.", retry: false };
  }
  if (message.includes("rate_limited")) {
    return { title: "Too many questions in a short period", detail: "Please wait a minute, then try again.", retry: true };
  }
  return { title: "Your question was not sent", detail: "Check your connection and try again.", retry: true };
}

/** The conversation inside `AssistantDock`. It carries the chat library and Markdown, so it downloads when it opens. */
export function AssistantChat(props: { listingId: string; owner: string }) {
  return (
    <PromptInputProvider>
      <Questions {...props} />
    </PromptInputProvider>
  );
}

function Questions({ listingId, owner }: { listingId: string; owner: string }) {
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat({ chat: chatFor(listingId, owner) });
  const summary = useSummary(listingId).data;
  const textarea = useRef<HTMLTextAreaElement>(null);
  const working = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const ask = (q: string) => {
    if (error) clearError();
    void sendMessage({ text: q.trim() });
    textarea.current?.focus();
  };
  const retry = () => {
    clearError();
    void regenerate();
    textarea.current?.focus();
  };
  const trouble = error ? failure(error.message) : null;
  const unanswered = !working && !error && !!last && (last.role === "user" || !text(last));
  const asked = messages.filter((m) => m.role === "user").map(text);
  // The one person the last answer was about, for "why did they get that score?".
  const named = last?.role === "assistant" ? answerParts(text(last)).flatMap((p) => ("people" in p ? p.people : [])) : [];
  const only = named.length === 1 ? named[0]! : undefined;
  const row = usePeople(listingId, only && !working ? [only.id] : []).data?.find((r) => r.application_id === only?.id);
  const about = row?.resume_score != null ? only?.name : undefined;
  const followUps = working || unanswered || error ? [] : candidateFollowUps(summary && {
    total: summary.total,
    waiting: summary.waiting,
    withdrawn: summary.counts.withdrawn ?? 0,
  }, asked, about);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0" aria-live="off" aria-label="Conversation">
        <ConversationContent className="gap-6">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<Sparkles className="size-8" aria-hidden />}
              title="Ask about these candidates"
              description="Answers are based on the current state of this listing's pipeline. The assistant has read-only access and never advances or stops candidates."
            />
          ) : null}
          {messages.map((m, i) => {
            const words = text(m);
            if (m.role === "user") {
              return (
                <Message key={m.id} from="user">
                  <MessageContent>
                    <ReadMore>{words}</ReadMore>
                  </MessageContent>
                </Message>
              );
            }
            const question = messages[i - 1];
            const why = !!question && /^\s*why\b/i.test(text(question));
            return (
              <Message key={m.id} from="assistant">
                <MessageContent className="w-full">
                  {answerParts(words).map((p, n) =>
                    "people" in p ? (
                      <CandidateRows key={n} listingId={listingId} people={p.people} closed={!!summary?.closure} why={why} />
                    ) : (
                      <MessageResponse key={n} components={{ a: AnswerLink }}>{p.text}</MessageResponse>
                    ),
                  )}
                  {words && !(working && m.id === last?.id) ? <CopyMessage text={words.replace(/\[([^\]]+)\]\(\/[^)]*\)/g, "$1")} /> : null}
                </MessageContent>
              </Message>
            );
          })}
          {working && !(last?.role === "assistant" && text(last)) ? (
            <ChatProgress steps={[{ id: "read", label: "Reading the pipeline", status: "running" }]} working />
          ) : null}
          {trouble ? (
            <TryAgain title={trouble.title} onRetry={trouble.retry ? retry : undefined}>{trouble.detail}</TryAgain>
          ) : unanswered ? (
            <TryAgain stopped title={last.role === "user" ? "This question has not been answered" : "Response stopped"} onRetry={retry} />
          ) : null}
          <FollowUps items={followUps} onPick={ask} label="Suggested questions" />
        </ConversationContent>
        <ConversationFollow turn={asked.length} />
        <ConversationScrollButton />
      </Conversation>
      <ReplyAnnouncer working={working} text={last?.role === "assistant" ? text(last).replace(/\]\([^)]*\)/g, "").replace(/\[/g, "") : ""} />
      <div className="flex flex-col gap-2 p-4 pt-0">
        <PromptInput
          onSubmit={({ text: q }) => {
            // Throwing keeps what was typed while an answer is on its way.
            if (working || !q.trim()) throw new Error("not ready");
            ask(q);
          }}
        >
          <PromptInputBody>
            <PromptInputTextarea ref={textarea} placeholder="For example: Which candidates are awaiting my decision?" aria-label="Ask about these candidates" />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit
              status={working ? status : "ready"}
              onStop={() => {
                void stop();
                textarea.current?.focus();
              }}
            />
          </PromptInputFooter>
        </PromptInput>
        <p className="text-xs text-muted-foreground">
          Candidate names and contact details are not shared with the AI. Review the candidate's page before you decide.
        </p>
      </div>
    </div>
  );
}
