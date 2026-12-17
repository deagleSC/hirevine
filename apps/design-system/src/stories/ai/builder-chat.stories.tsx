import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, Sparkles } from "lucide-react";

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
import { Button } from "@hirevine/ui/components/button";

const REPLY = `Here's a draft for **Senior Backend Engineer** (senior, Bengaluru). The pipeline has five steps: resume analysis against 6 criteria, a take-home, a 30-minute online assessment, a 20-minute AI interview, then the outcome.

Tell me what to change, such as “drop the take-home”.`;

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
                  <p>Senior Backend Engineer, Payments. 5+ years of Python, PostgreSQL and AWS…</p>
                </MessageContent>
              </Message>
              <Message from="assistant">
                <MessageContent>
                  <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label="What the assistant did">
                    {["Reading your message", "Drafting the listing", "Building the five-step pipeline"].map((s) => (
                      <li key={s} className="flex items-center gap-1.5"><Check className="size-3.5 text-success-foreground" aria-hidden />{s}</li>
                    ))}
                  </ul>
                  <MessageResponse>{REPLY}</MessageResponse>
                </MessageContent>
              </Message>
              <Message from="user">
                <MessageContent><p>Make the online assessment 45 minutes</p></MessageContent>
              </Message>
              <Message from="assistant">
                <MessageContent>
                  <MessageResponse>Here's the change. Review it and apply it when it looks right.</MessageResponse>
                  <div className="flex flex-col gap-3 rounded-lg border p-3">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Sparkles className="size-4 text-violet-foreground" aria-hidden /> Suggested change
                    </div>
                    <ul className="list-disc pl-5 text-sm"><li>Set the online assessment time limit (minutes) to 45</li></ul>
                    <div className="flex gap-2">
                      <Button size="sm">Apply</Button>
                      <Button size="sm" variant="ghost">Discard</Button>
                    </div>
                  </div>
                </MessageContent>
              </Message>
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
  parameters: { docs: { description: { component: "AI Elements Conversation, Message and PromptInput as the JD-to-pipeline assistant uses them." } } },
} satisfies Meta<typeof Chat>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithSuggestion: Story = {};
export const Empty: Story = { args: { empty: true } };
