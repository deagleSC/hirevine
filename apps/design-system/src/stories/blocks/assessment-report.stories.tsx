import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { AssessmentReport, type ReportQuestion } from "@hirevine/ui/blocks/assessment-report";
import { Button } from "@hirevine/ui/components/button";

const QUESTIONS: ReportQuestion[] = [
  { number: 1, kind: "mcq", prompt: "Which index best serves a query filtering on tenant_id and created_at, newest first?", skill: "PostgreSQL",
    difficulty: "medium", answered: true, value: 1, options: ["A composite index on (tenant_id, created_at desc)", "Separate indexes on each column",
      "A hash index on created_at", "No index: a sequential scan is fastest"], answerIndex: 0, choice: 0 },
  { number: 2, kind: "mcq", prompt: "What does `await asyncio.gather(*tasks)` do if one task raises?", skill: "Python", difficulty: "easy",
    answered: true, value: 0, options: ["Cancels every other task and returns None", "Raises the first exception; other tasks keep running",
      "Swallows the exception", "Retries the failed task once"], answerIndex: 1, choice: 0 },
  { number: 3, kind: "open", prompt: "A request to the orders API sometimes takes 8 seconds. How would you find the cause?", skill: "Python",
    difficulty: "hard", answered: true, value: 0.67,
    text: "First I'd look at the p99 latency by endpoint in the metrics.\nThen trace one slow request end to end to see which span takes the time.\nI suspect a missing index on the orders lookup.",
    points: [
      { point: "Measures before changing anything", met: 2, quote: "look at the p99 latency by endpoint in the metrics" },
      { point: "Narrows the cause with tracing or logs", met: 2, quote: "trace one slow request end to end" },
      { point: "Checks the fix worked", met: 0, quote: "" },
    ],
    feedback: "Strong diagnosis; doesn't say how the fix would be verified." },
];

const meta = {
  title: "Blocks/Assessment report",
  component: AssessmentReport,
  args: {
    score: 64, status: "graded", threshold: 60, recommendation: "advance", timeLimitMinutes: 30, timeUsedSeconds: 1460,
    submittedBy: "candidate", resumes: 1, answered: 3, total: 3, mcq: { correct: 1, total: 2 }, open: { points: 4, max: 6 },
    skills: [{ skill: "PostgreSQL", score: 100, questions: 1 }, { skill: "Python", score: 33.5, questions: 2 }], questions: QUESTIONS,
  },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-2xl">{Story()}</div>],
} satisfies Meta<typeof AssessmentReport>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Graded: score, time used, skills, then every question. Opening one shows the answer and its evidence. */
export const Graded: Story = {
  args: { footer: <Button variant="outline" size="sm">Change score</Button> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /takes 8 seconds/ }));
    await expect(canvas.getByText("trace one slow request end to end")).toBeInTheDocument();
  },
};

/** The time ran out and the saved answers were handed in; the candidate reconnected twice. */
export const TimedOut: Story = {
  args: { submittedBy: "timeout", resumes: 2, score: 41, recommendation: "stop", answered: 2 },
};

/** Instructions aimed at the AI were found in an answer: flagged, and its quotes don't count. */
export const Flagged: Story = {
  args: { flags: ["possible_injection"], questions: QUESTIONS.map((q) => (q.number === 3 ? { ...q, flagged: true } : q)) },
};

export const InProgress: Story = { args: { status: "in_progress", score: null, submittedBy: null, answered: 1, mcq: null, open: null, skills: [], questions: [] } };

export const NeedsReview: Story = { args: { status: "needs_review", score: null, submittedBy: "candidate", skills: [], questions: [] } };
