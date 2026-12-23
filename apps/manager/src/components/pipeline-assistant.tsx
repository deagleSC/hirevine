import { Chat, useChat } from "@ai-sdk/react";
import { Link } from "@tanstack/react-router";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Loader, PanelRightClose, PanelRightOpen, Sparkles } from "lucide-react";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";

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
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";
import { authFetch } from "@hirevine/web-core";

import { auth } from "../api";
import { API_URL } from "../env";

const fetcher = authFetch(auth);

const SUGGESTIONS = ["Who is waiting on me?", "Who scored highest on the resume?", "Give me a summary", "Who withdrew?"];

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

function AssistantChat({ listingId, owner }: { listingId: string; owner: string }) {
  const { messages, sendMessage, status, error, clearError } = useChat({ chat: chatFor(listingId, owner) });
  const working = status === "submitted" || status === "streaming";
  const ask = (q: string) => {
    if (!q.trim() || working) return;
    void sendMessage({ text: q });
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<Sparkles className="size-8" aria-hidden />}
              title="Ask about these candidates"
              description="Answers come from this listing's pipeline as it is now. The assistant reads; it never moves or stops anyone."
            />
          ) : null}
          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.role === "user" ? (
                  <p className="whitespace-pre-wrap">{text(m)}</p>
                ) : (
                  <MessageResponse components={{ a: AnswerLink }}>{text(m)}</MessageResponse>
                )}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader className="size-4 animate-spin" aria-hidden /> Reading the pipeline
            </p>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="flex flex-col gap-3 p-4 pt-0">
        {messages.length === 0 ? (
          <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
            {SUGGESTIONS.map((s) => (
              <Button key={s} type="button" size="sm" variant="outline" className="rounded-full" onClick={() => ask(s)}>
                {s}
              </Button>
            ))}
          </div>
        ) : null}
        {error ? (
          <Note tone={error.message.includes("ai_budget_reached") ? "warning" : "danger"} title="That question didn't go through">
            {error.message.includes("ai_budget_reached")
              ? "Hirevine's AI has reached today's limit for your workspace. It's back after midnight IST."
              : error.message.includes("rate_limited")
                ? "That's a lot of questions in a short time. Wait a minute, then ask again."
                : "Check your connection and ask again."}{" "}
            <button type="button" className="text-link underline-offset-2" onClick={clearError}>
              Dismiss
            </button>
          </Note>
        ) : null}
        <PromptInput onSubmit={({ text: q }) => ask(q)}>
          <PromptInputBody>
            <PromptInputTextarea placeholder="Who is waiting on me? Why did someone score low?" aria-label="Ask about these candidates" />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit status={status} disabled={working} />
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

function useWide() {
  const query = "(min-width: 1280px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

const TITLE = "Ask about candidates";
const ABOUT = "Where people are, who is waiting on you, and how they scored.";

/** "Ask about candidates", docked to the right of a listing's pages and open unless the manager folded it
 *  away (remembered). It answers questions about this listing's pipeline. On narrow screens, where it would
 *  crowd the page, it's a button in the corner that opens a sheet. */
export function AssistantDock({ listingId, owner, children }: { listingId: string; owner: string; children: ReactNode }) {
  const wide = useWide();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === "1");
  const fold = (v: boolean) => {
    setCollapsed(v);
    localStorage.setItem(COLLAPSED, v ? "1" : "0");
  };
  if (!wide) {
    return (
      <>
        {children}
        <Sheet>
          <SheetTrigger asChild>
            <Button size="icon" className="fixed right-4 bottom-4 z-20 size-12 rounded-full shadow-lg" aria-label={TITLE}>
              <Sparkles aria-hidden />
            </Button>
          </SheetTrigger>
          <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
            <SheetHeader className="border-b">
              <SheetTitle>{TITLE}</SheetTitle>
              <SheetDescription>{ABOUT}</SheetDescription>
            </SheetHeader>
            <AssistantChat listingId={listingId} owner={owner} />
          </SheetContent>
        </Sheet>
      </>
    );
  }
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {collapsed ? (
        <div className="flex shrink-0 flex-col items-center border-l p-2">
          <Button size="icon" variant="ghost" aria-label={`Open ${TITLE}`} onClick={() => fold(false)}>
            <PanelRightOpen aria-hidden />
          </Button>
        </div>
      ) : (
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
      )}
    </div>
  );
}
