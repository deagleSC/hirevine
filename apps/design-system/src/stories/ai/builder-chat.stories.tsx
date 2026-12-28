import type { Meta, StoryObj } from "@storybook/react-vite";
import { Send, Sparkles } from "lucide-react";
import { useState } from "react";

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
import {
  ChangeCard,
  ChatCard,
  ChatProgress,
  Checklist,
  CopyMessage,
  FileChip,
  FlaggedLine,
  FollowUps,
  ReadMore,
  TryAgain,
  type ChangeStatus,
} from "@hirevine/ui/blocks/chat";
import { Button } from "@hirevine/ui/components/button";

const REPLY = `Here's a draft for **Senior Backend Engineer** (senior, Bengaluru). The pipeline has five steps: resume analysis against 6 criteria, a take-home, a 30-minute online assessment, a 20-minute AI interview, then the outcome.

Tell me what to change, such as “drop the take-home”.`;

const JD = `Senior Backend Engineer, Payments

You will design REST APIs in Python, own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS`;

const STEPS = ["Reading your message", "Drafting the listing", "Building the five-step pipeline"].map((label, i) => ({
  id: String(i), label, status: "done" as const,
}));

const CHANGES = [
  { id: "online_assessment", label: "Online assessment", lines: [{ label: "Time limit", before: "30 min", after: "45 min" }] },
  { id: "resume_analysis", label: "Resume analysis", lines: [{ label: "Criterion", after: "Kafka" }, { label: "Python: weight", before: "3", after: "5" }] },
];

function Composer() {
  return (
    <PromptInput onSubmit={() => {}}>
      <PromptInputBody>
        <PromptInputTextarea placeholder="Paste a job description or ask for a change…" aria-label="Message the assistant" />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools />
        <PromptInputSubmit status="ready" />
      </PromptInputFooter>
    </PromptInput>
  );
}

function Suggestion() {
  const [status, setStatus] = useState<ChangeStatus>("pending");
  return (
    <ChangeCard
      groups={CHANGES}
      status={status}
      onApply={() => setStatus("applied")}
      onDiscard={() => setStatus("rejected")}
      onUndo={() => setStatus("undone")}
    />
  );
}

function Chat({ empty = false }: { empty?: boolean }) {
  return (
    <div className="flex h-[560px] flex-col rounded-lg border">
      <Conversation className="min-h-0">
        <ConversationContent>
          {empty ? (
            <ConversationEmptyState icon={<Sparkles className="size-8" aria-hidden />} title="Start with the job description"
              description="Paste it here and Hirevine drafts the listing and a five-step pipeline." />
          ) : (
            <>
              <Message from="user">
                <MessageContent>
                  <FileChip name="Senior Backend Engineer.pdf" detail="412 words" />
                  <ReadMore>{JD}</ReadMore>
                </MessageContent>
              </Message>
              <Message from="assistant">
                <MessageContent className="w-full">
                  <ChatProgress steps={STEPS} working={false} />
                  <MessageResponse>{REPLY}</MessageResponse>
                  <FlaggedLine
                    category="Native speaker"
                    where="In the description"
                    line="Native English speaker"
                    fix={{ before: "Native English speaker", after: "Fluent English speaker" }}
                    reason="“Native speaker” screens on origin, not ability."
                    onUse={() => {}}
                    onKeep={() => {}}
                  />
                  <CopyMessage text={REPLY} />
                </MessageContent>
              </Message>
              <Message from="user">
                <MessageContent><ReadMore>Set the online assessment to 45 minutes</ReadMore></MessageContent>
              </Message>
              <Message from="assistant">
                <MessageContent className="w-full">
                  <MessageResponse>Here's the change. Review it and apply it when it looks right.</MessageResponse>
                  <Suggestion />
                </MessageContent>
              </Message>
              <FollowUps items={["Remove the take-home assignment", "Set the AI interview to 30 minutes"]} onPick={() => {}} />
            </>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="p-4 pt-0"><Composer /></div>
    </div>
  );
}

const meta = {
  title: "AI/Builder chat",
  component: Chat,
  parameters: { docs: { description: { component: "AI Elements Conversation, Message and PromptInput with Hirevine's chat parts (blocks/chat), as the JD-to-pipeline assistant uses them. Messages over four lines are cut with Read more." } } },
} satisfies Meta<typeof Chat>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithSuggestion: Story = {};
export const Empty: Story = { args: { empty: true } };

/** What a chat shows while it works, when a reply was stopped or lost, and before a listing goes live. */
export const States: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-6">
      <ChatProgress steps={[{ id: "a", label: "Drafting the listing", status: "running" }]} working />
      <TryAgain stopped title="Response stopped" onRetry={() => {}} />
      <TryAgain title="Your message was not sent" onRetry={() => {}}>Check your connection and try again.</TryAgain>
      <ChatCard icon={<Send className="size-4 text-muted-foreground" aria-hidden />} title="Before you publish">
        <Checklist
          items={[
            { id: "a", label: "Job title", done: true },
            { id: "b", label: "1 line may screen people out", done: false, action: { label: "View requirement", onClick: () => {} } },
          ]}
        />
      </ChatCard>
      <ChatCard title="Ready to publish" footer={<Button size="sm">Publish</Button>} />
    </div>
  ),
};
