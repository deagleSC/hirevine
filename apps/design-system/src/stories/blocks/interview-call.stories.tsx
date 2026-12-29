import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mic, Video } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";

import { InterviewCall } from "@hirevine/ui/blocks/interview-call";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";

const STARTED = "2026-12-09T10:00:00Z";
const at = (seconds: number) => new Date(Date.parse(STARTED) + seconds * 1000).toISOString();
const TRANSCRIPT = [
  { ordinal: 1, speaker: "interviewer" as const, kind: "opening", at: at(4), text: "Hi Aarav, I'm Hirevine's AI interviewer for the Backend Engineer role. You built a payouts API at your last company. How did you stop a retry from paying twice?" },
  { ordinal: 2, speaker: "candidate" as const, kind: "answer", at: at(31), text: "Every request carries an idempotency key, stored with a unique index. A retry with the same key gets the first response back." },
  { ordinal: 3, speaker: "interviewer" as const, kind: "reply", at: at(74), text: "And if two retries arrive at the same moment?" },
  { ordinal: 4, speaker: "candidate" as const, kind: "answer", at: at(92), text: "The second insert fails on the index, so it waits for the first one and then reads its stored response." },
  { ordinal: 5, speaker: "interviewer" as const, kind: "reply", at: at(131), text: "What would you change if traffic grew ten times?" },
];

const meta = {
  title: "Blocks/Interview call",
  component: InterviewCall,
  args: {
    title: "Backend Engineer, Payments",
    company: "Acme Labs",
    startedAt: STARTED,
    secondsLeft: 678,
    interviewer: "listening",
    candidate: { name: "Aarav Sharma" },
    transcript: TRANSCRIPT,
    onEnd: fn(),
    controls: (
      <>
        <Button variant="outline" size="icon" className="size-11 rounded-full" aria-label="Mute"><Mic aria-hidden /></Button>
        <Button variant="outline" size="icon" className="size-11 rounded-full" aria-label="Turn camera on"><Video aria-hidden /></Button>
      </>
    ),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof InterviewCall>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The candidate is answering: their tile and the transcript show it. */
export const CandidateSpeaking: Story = {
  args: { candidate: { name: "Aarav Sharma", speaking: true } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You are speaking")).toBeVisible();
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
      { ordinal: 6, speaker: "interviewer", kind: "notice", at: at(150), text: "I noticed you left the interview screen. This is warning 2 of 3. One more will end the interview." },
    ],
    notice: (
      <Note tone="warning" title="Full screen is off">
        <Button size="sm">Return to full screen</Button>
      </Note>
    ),
  },
};
