import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { AssessmentTimer, formatClock, QuestionGrid, SaveStatus } from "@hirevine/ui/blocks/assessment";

const meta = {
  title: "Blocks/Assessment",
  component: AssessmentTimer,
  args: { secondsLeft: 1745 },
  parameters: { layout: "padded" },
} satisfies Meta<typeof AssessmentTimer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Time to spare: calm blue, with the clock icon. Screen readers get the time in words. */
export const Timer: Story = {
  play: async ({ canvasElement }) => {
    const timer = within(canvasElement).getByRole("timer");
    await expect(timer).toHaveAccessibleName("Time remaining: 30 minutes remaining");
    await expect(timer).toHaveTextContent("29:05");
  },
};

/** From five minutes the timer turns amber. */
export const TimerFiveMinutes: Story = { args: { secondsLeft: 287 } };

/** In the last minute it turns red, and says "Less than a minute left". */
export const TimerLastMinute: Story = { args: { secondsLeft: 42 } };

export const ClockFormat: Story = {
  render: () => <p className="text-sm">{[formatClock(3725), formatClock(59), formatClock(-3)].join(" · ")}</p>,
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent("1:02:05 · 0:59 · 0:00");
  },
};

/** Where the answers are: saved, on their way, held on the device while offline, or retrying. */
export const SaveStates: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <SaveStatus state="saved" />
      <SaveStatus state="saving" />
      <SaveStatus state="offline" />
      <SaveStatus state="error" />
    </div>
  ),
};

const QUESTIONS = Array.from({ length: 12 }, (_, i) => ({ id: `q${i + 1}`, number: i + 1, answered: [0, 1, 2, 4, 7].includes(i) }));

/** The question grid: answered questions are filled, the open one is ringed. */
export const Grid: Story = {
  args: { secondsLeft: 0 },
  render: function Render() {
    const [current, setCurrent] = useState("q4");
    const onSelect = fn((id: string) => setCurrent(id));
    return <QuestionGrid questions={QUESTIONS} current={current} onSelect={onSelect} className="max-w-64" />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("button", { name: /, answered$/ })).toHaveLength(5);
    const q6 = canvas.getByRole("button", { name: "Question 6, not answered" });
    await userEvent.click(q6);
    await expect(q6).toHaveAttribute("aria-current", "step");
  },
};
