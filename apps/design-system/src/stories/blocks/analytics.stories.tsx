import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import {
  AgreementRadial,
  ChartCard,
  FairnessTable,
  FunnelChart,
  type NodeRate,
  DayLine,
  ScoreLine,
  SpreadRadar,
  StageTimeChart,
  VolumeChart,
} from "@hirevine/ui/blocks/analytics";

// The analytics charts (Phase 8): shadcn charts with the chart-1 to chart-5 colours, one idea per chart, each with a
// screen-reader table of its numbers.

const meta = {
  title: "Blocks/Analytics",
  component: ChartCard,
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-2xl">{Story()}</div>],
} satisfies Meta<typeof ChartCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const FUNNEL = [
  { key: "applied", label: "Applied", count: 48 },
  { key: "resume_analysis:completed", label: "Completed resume analysis", count: 46 },
  { key: "take_home:reached", label: "Reached take-home", count: 18 },
  { key: "take_home:completed", label: "Completed take-home", count: 14 },
  { key: "online_assessment:reached", label: "Reached online assessment", count: 11 },
  { key: "online_assessment:completed", label: "Completed online assessment", count: 10 },
  { key: "ai_interview:reached", label: "Reached ai interview", count: 6 },
  { key: "ai_interview:completed", label: "Completed ai interview", count: 5 },
  { key: "shortlisted", label: "Shortlisted", count: 3 },
];

const DAYS = Array.from({ length: 21 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
  count: [0, 3, 6, 4, 8, 2, 1, 5, 7, 3, 2, 4, 1, 0, 2, 3, 1, 0, 1, 0, 0][i]!,
}));

const BINS = [0, 0, 1, 2, 4, 6, 9, 11, 8, 5].map((count, i) => ({ start: i * 10, end: i < 9 ? i * 10 + 9 : 100, count }));

const node = (node_type: string, label: string, reached: number, completed: number, advanced: number, stopped: number,
  inNode: number | null, toComplete: number | null, uneven = false): NodeRate => ({
  node_type, label, reached, completed, completion_rate: reached ? completed / reached : null, advanced, stopped,
  pass_rate: advanced + stopped ? advanced / (advanced + stopped) : null, median_hours_in_node: inNode,
  median_hours_to_complete: toComplete, uneven,
});

const NODES = [
  node("resume_analysis", "Resume analysis", 48, 46, 18, 28, 20, 0.1),
  node("take_home", "Take-home", 18, 14, 2, 12, 110, 60, true),
  node("online_assessment", "Online assessment", 11, 10, 6, 4, 30, 18),
  node("ai_interview", "AI interview", 6, 5, 3, 2, 40, 22),
];

/** A ring of where everyone is now, beside the count at each step. The numbers are also in a table for screen readers. */
export const Funnel: Story = {
  args: { title: "Funnel", description: "Applied, then reached and completed each stage, then shortlisted.", children: <FunnelChart steps={FUNNEL} /> },
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole("table", { hidden: true });
    await expect(within(table).getByText("Shortlisted")).toBeInTheDocument();
  },
};

/** Applications per day as an area, with a Daily/Weekly toggle. */
export const Applications: Story = {
  args: { title: "Applications", description: "Per day since publishing (IST).", children: <VolumeChart days={DAYS} /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Weekly" }));
    await expect(canvas.getByRole("button", { name: "Weekly" })).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("table", { hidden: true })).toHaveTextContent("Applications per week");
  },
};

/** How scores spread, as a line, with the threshold marked. */
export const ScoreDistribution: Story = {
  args: { title: "Resume analysis", description: "46 scored, median 68; 31 at or above the threshold",
    children: <ScoreLine bins={BINS} threshold={60} label="Resume score" /> },
};

/** Median days in each stage, against the candidates' own time to hand in. */
export const TimeInStage: Story = {
  args: { title: "Time in each stage", description: "Median days from invitation to your decision, and to the hand-in.",
    children: <StageTimeChart nodes={NODES} /> },
};

/** How often the team agreed with the AI's recommendation, with the breakdown below. */
export const Agreement: Story = {
  args: { title: "AI agreement", description: "Your decisions against the AI's recommendation.",
    children: <AgreementRadial rate={0.82} agreed={41} decisions={50} /> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("agreement-breakdown")).toHaveTextContent("Followed the recommendation41Decided differently9");
  },
};

/** No decisions yet: the radial shows a dash and says so. */
export const AgreementEmpty: Story = {
  args: { title: "AI agreement", children: <AgreementRadial rate={null} agreed={0} decisions={0} /> },
};

/** What each feature spent, this period against the one before. */
export const CostByFeature: Story = {
  args: { title: "Cost by feature", description: "This month against last month.",
    children: (
      <SpreadRadar
        now="This month"
        before="Last month"
        format={(n) => `$${n.toFixed(2)}`}
        rows={[
          { label: "Resume analysis", value: 8.2, previous: 6.1 },
          { label: "Take-home review", value: 5.4, previous: 5.9 },
          { label: "Assessment", value: 3.1, previous: 2.4 },
          { label: "AI interview", value: 9.6, previous: 7.2 },
          { label: "Outcome drafts", value: 2.2, previous: 1.8 },
          { label: "Assistant", value: 1.4, previous: 0.9 },
        ]}
      />
    ) },
};

/** One figure a day against its limit. */
export const DailyLine: Story = {
  args: { title: "AI spend per day", children: <DayLine label="Spend" limit={{ value: 6, label: "Daily limit" }} days={DAYS.map((d) => ({ day: d.day, value: d.count / 2 }))} /> },
};

/** The fairness view: pass rates per stage, a stage that passes far fewer people marked for review. */
export const PassRates: Story = {
  args: { title: "Pass rates by stage", description: "A prompt to review a stage's settings, not a demographic report.",
    children: <FairnessTable nodes={NODES} /> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Review suggested")).toBeInTheDocument();
  },
};
