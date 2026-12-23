import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mic } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";

import { InterviewCall } from "@hirevine/ui/blocks/interview-call";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";

const TRANSCRIPT = [
  { ordinal: 1, speaker: "interviewer" as const, kind: "opening", text: "Hi, I'm Hirevine's AI interviewer for the Backend engineer role. Let's begin. Tell me about an API you designed." },
  { ordinal: 2, speaker: "candidate" as const, kind: "aside", text: "Hi, am I audible?" },
  { ordinal: 3, speaker: "interviewer" as const, kind: "reply", text: "Yes, I can hear you clearly. Tell me about an API you designed." },
  { ordinal: 4, speaker: "candidate" as const, kind: "answer", text: "I built the payouts API at Ledgerly. Every request carries an idempotency key." },
];

const meta = {
  title: "Blocks/Interview call",
  component: InterviewCall,
  args: {
    title: "Backend engineer, payments",
    secondsLeft: 678,
    interviewer: "listening",
    candidate: { name: "Aarav Sharma" },
    transcript: TRANSCRIPT,
    onEnd: fn(),
    controls: (
      <Button variant="outline" size="lg" className="h-11 rounded-full">
        <Mic aria-hidden /> Mute
      </Button>
    ),
  },
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <div className="flex h-svh flex-col">{Story()}</div>],
} satisfies Meta<typeof InterviewCall>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The candidate is answering: their tile and the transcript show it. */
export const CandidateSpeaking: Story = {
  args: { candidate: { name: "Aarav Sharma", speaking: true } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You're speaking")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "End interview" }));
    await expect(args.onEnd).toHaveBeenCalled();
  },
};

/** The interviewer is preparing its reply. */
export const Thinking: Story = { args: { interviewer: "thinking" } };

/** The interviewer is speaking. */
export const InterviewerSpeaking: Story = { args: { interviewer: "speaking" } };

/** Warnings stay in view, and the interviewer's words about them stand out in the transcript. */
export const Warned: Story = {
  args: {
    warnings: [
      { category: "integrity", number: 1, detail: "Left the interview tab or minimised the window" },
      { category: "integrity", number: 2, detail: "Left full screen" },
    ],
    transcript: [
      ...TRANSCRIPT,
      { ordinal: 5, speaker: "interviewer", kind: "notice", text: "I noticed you left the interview screen. This is warning 2 of 3. One more will end the interview." },
    ],
    notice: (
      <Note tone="warning" title="You're not in full screen">
        <Button size="sm">Back to full screen</Button>
      </Note>
    ),
  },
};
