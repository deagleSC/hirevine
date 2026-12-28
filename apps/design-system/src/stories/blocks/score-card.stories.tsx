import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { ScoreCard, type ScoreCriterion } from "@hirevine/ui/blocks/score-card";
import { Button } from "@hirevine/ui/components/button";

const CRITERIA: ScoreCriterion[] = [
  { id: "python", name: "Python services in production", score: 4, max: 4, mustHave: true,
    quote: "Built and ran FastAPI services handling 3k requests a second", where: "Line 12",
    rationale: "Direct, recent production work." },
  { id: "postgres", name: "PostgreSQL schema design", score: 3, max: 4,
    quote: "Designed the multi-tenant Postgres schema with row-level security", where: "Line 18" },
  { id: "events", name: "Event-driven systems", score: 1, max: 4, quote: "Consumed Kafka topics for billing", where: "Line 22" },
  { id: "k8s", name: "Kubernetes", score: 0, max: 4, rationale: "Not mentioned." },
];

const meta = {
  title: "Blocks/Score card",
  component: ScoreCard,
  args: { title: "Resume", score: 72, threshold: 60, recommendation: "advance", criteria: CRITERIA },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-xl">{Story()}</div>],
} satisfies Meta<typeof ScoreCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** AI scored, above the threshold: every point cites a line of the redacted resume. */
export const Recommended: Story = {};

export const BelowThreshold: Story = { args: { score: 38, recommendation: "stop", criteria: CRITERIA.map((c) => ({ ...c, score: Math.min(c.score, 1) })) } };

/** The resume tried to instruct the AI: the quote from that line is dropped and the card says so. */
export const Flagged: Story = { args: { flags: ["Possible prompt injection", "Missing an essential requirement"] } };

/** A manager changed the score: the AI's score and their note stay visible. */
export const Overridden: Story = { args: { score: 65, override: { aiScore: 48, note: "Ran Postgres at scale at a previous job, which the resume undersells." } } };

export const Scoring: Story = { args: { score: null, recommendation: null, criteria: [] } };

/** Choosing a criterion lets the page jump to the quoted line. */
export const SelectCriterion: Story = {
  args: { onSelectCriterion: fn(), footer: <Button variant="outline" size="sm">Change score</Button> },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /PostgreSQL schema design/ }));
    await expect(args.onSelectCriterion).toHaveBeenCalledWith("postgres");
  },
};
