import { Chat, useChat } from "@ai-sdk/react";
import { Link, useRouterState } from "@tanstack/react-router";
import { DefaultChatTransport, type UIMessage } from "ai";
import { PanelRightClose, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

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
import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";
import { authFetch } from "@hirevine/web-core";

import { auth } from "../api";
import { API_URL } from "../env";
import { answerParts } from "../lib/answers";
import { useBoard } from "../lib/board";
import { decidable } from "../lib/decisions";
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

/** One conversation per listing (and person), kept while the app is open, so it carries on as the manager
 *  moves between the listing, its candidates and a candidate's page. Nothing is stored on the server. */
const chats = new Map<string, Chat<UIMessage>>();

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

/** Answers name candidates: drop every conversation when the manager signs out. */
export function forgetChats() {
  chats.clear();
}

function failure(message: string): { title: string; detail: string; retry: boolean } {
  if (message.includes("ai_budget_reached")) {
    return { title: "Hirevine's AI has reached today's limit", detail: "It's back after midnight IST.", retry: false };
  }
  if (message.includes("rate_limited")) {
    return { title: "That's a lot of questions in a short time", detail: "Wait a minute, then try again.", retry: true };
  }
  return { title: "That question didn't go through", detail: "Check your connection and try again.", retry: true };
}

function AssistantChat(props: { listingId: string; owner: string }) {
  return (
    <PromptInputProvider>
      <Questions {...props} />
    </PromptInputProvider>
  );
}

function Questions({ listingId, owner }: { listingId: string; owner: string }) {
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat({ chat: chatFor(listingId, owner) });
  const board = useBoard(listingId).data;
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
  const about = named.length === 1 && board?.rows.find((r) => r.application_id === named[0]!.id)?.resume_score != null ? named[0]!.name : undefined;
  const followUps = working || unanswered || error ? [] : candidateFollowUps(board && {
    total: board.rows.length,
    waiting: board.closure ? 0 : board.rows.filter((r) => decidable(r).stop).length,
    withdrawn: board.rows.filter((r) => r.status === "withdrawn").length,
  }, asked, about);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0" aria-live="off" aria-label="Conversation">
        <ConversationContent className="gap-6">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<Sparkles className="size-8" aria-hidden />}
              title="Ask about these candidates"
              description="Answers come from this listing's pipeline as it is now. The assistant reads; it never moves or stops anyone."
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
                      <CandidateRows key={n} listingId={listingId} people={p.people} board={board} why={why} />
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
            <TryAgain stopped title={last.role === "user" ? "This question has no answer yet" : "You stopped this answer"} onRetry={retry} />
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
            <PromptInputTextarea ref={textarea} placeholder="Who is waiting on me? Why did someone score low?" aria-label="Ask about these candidates" />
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
          Candidates' names and contact details aren't sent to the AI. Check a candidate's page before you decide.
        </p>
      </div>
    </div>
  );
}

const COLLAPSED = "hirevine-assistant-collapsed";

function useAtLeast(px: number) {
  const query = `(min-width: ${px}px)`;
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

const TITLE = "Ask about candidates";
const ABOUT = "Where people are, who is waiting on you, and how they scored.";

/** "Ask about candidates" answers questions about one listing's pipeline. A button in the corner opens it: beside
 *  the page where there's room for both, over it on smaller screens. On very wide screens it starts open. What
 *  the manager chooses is remembered. */
export function AssistantDock({ listingId, owner, children }: { listingId: string; owner: string; children: ReactNode }) {
  const beside = useAtLeast(1280);
  const roomy = useAtLeast(1600);
  const [choice, setChoice] = useState(() => localStorage.getItem(COLLAPSED));
  const [sheet, setSheet] = useState(false);
  const docked = beside && (choice === null ? roomy : choice === "0");
  const fold = (v: boolean) => {
    setChoice(v ? "1" : "0");
    localStorage.setItem(COLLAPSED, v ? "1" : "0");
  };
  // Following a link in an answer: get out of the way of the page it opens.
  const href = useRouterState({ select: (s) => s.location.href });
  useEffect(() => setSheet(false), [href]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {docked ? (
        <aside aria-label={TITLE} className="flex w-88 shrink-0 flex-col border-l">
          <div className="flex items-start gap-2 border-b px-4 py-3">
            <div className="flex flex-1 flex-col gap-0.5">
              <h2 className="font-medium">{TITLE}</h2>
              <p className="text-xs text-muted-foreground">{ABOUT}</p>
            </div>
            <Button size="icon-sm" variant="ghost" aria-label={`Close ${TITLE}`} onClick={() => fold(true)}>
              <PanelRightClose aria-hidden />
            </Button>
          </div>
          <AssistantChat listingId={listingId} owner={owner} />
        </aside>
      ) : (
        <Button
          variant="outline"
          className="fixed right-4 bottom-4 z-20 h-12 rounded-full bg-background shadow-lg max-sm:w-12 max-sm:p-0 sm:px-5 dark:bg-card"
          aria-label={`Open ${TITLE}`}
          onClick={() => (beside ? fold(false) : setSheet(true))}
        >
          <Sparkles className="text-violet-foreground" aria-hidden />
          <span className="max-sm:hidden">{TITLE}</span>
        </Button>
      )}
      <Sheet open={sheet && !beside} onOpenChange={setSheet}>
        <SheetContent tall className="flex w-full flex-col gap-0 sm:max-w-lg">
          <SheetHeader className="border-b">
            <SheetTitle>{TITLE}</SheetTitle>
            <SheetDescription>{ABOUT}</SheetDescription>
          </SheetHeader>
          <AssistantChat listingId={listingId} owner={owner} />
        </SheetContent>
      </Sheet>
    </div>
  );
}
