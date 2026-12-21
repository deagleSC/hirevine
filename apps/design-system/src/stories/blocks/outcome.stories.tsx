import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DecisionBadge, MessageStatusBadge, OutcomeLetter, OutcomeRank, OutcomeScore } from "@hirevine/ui/blocks/outcome";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

const BODY = `Hi Asha,

Thank you for the time you gave to your application for Backend Engineer. We won't be moving forward with it this time.

What stood out:
- Your take-home showed a careful, well-organised test suite.
- Your resume shows steady work on Python services.

Where you could grow:
- More visible experience with SQL joins and grouping would strengthen future applications.

We appreciate your interest and wish you the best in your search.

The hiring team at Acme Labs`;

const meta = {
  title: "Blocks/Outcome",
  component: OutcomeLetter,
  args: {
    title: "Backend Engineer",
    company: "Acme Labs",
    decision: "not_selected",
    body: BODY,
    steps: [
      { label: "Resume", reached: true },
      { label: "Take-home", reached: true },
      { label: "AI interview", reached: false },
    ],
  },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-2xl">{Story()}</div>],
} satisfies Meta<typeof OutcomeLetter>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What a candidate sees once the hiring team releases outcomes: the decision and feedback, never a score. */
export const NotSelected: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("list", { name: "Steps" })).toBeVisible();
    await expect(canvas.queryByText(/percentile|rank/i)).toBeNull();
  },
};

export const Shortlisted: Story = {
  args: {
    decision: "shortlisted",
    body: "Hi Asha,\n\nThank you for applying for Backend Engineer at Acme Labs. We're glad to tell you that you've been shortlisted.\n\nThe hiring team will contact you about the next steps.\n\nThe hiring team at Acme Labs",
    steps: [
      { label: "Resume", reached: true },
      { label: "Take-home", reached: true },
      { label: "AI interview", reached: true },
    ],
  },
};

/** The hiring team's table: absolute score with coverage, rank among people who did the same steps, the
 *  decision and where each message is. */
export const HiringTeamTable: Story = {
  render: () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Candidate</TableHead>
          <TableHead className="text-right">Score</TableHead>
          <TableHead>Rank</TableHead>
          <TableHead>Decision</TableHead>
          <TableHead>Message</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>Asha Rao</TableCell>
          <TableCell className="text-right"><OutcomeScore absolute={82} done={3} total={3} /></TableCell>
          <TableCell><OutcomeRank relative={{ rank: 1, poolSize: 12, percentile: 100, poolLabel: "Completed every step" }} /></TableCell>
          <TableCell><DecisionBadge decision="shortlist" /></TableCell>
          <TableCell><MessageStatusBadge status="drafted" /></TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Vikram Shah</TableCell>
          <TableCell className="text-right"><OutcomeScore absolute={61} done={2} total={3} /></TableCell>
          <TableCell><OutcomeRank relative={{ rank: 3, poolSize: 4, percentile: null, poolLabel: "Completed resume and take-home" }} /></TableCell>
          <TableCell><DecisionBadge decision="not_selected" /></TableCell>
          <TableCell><MessageStatusBadge status="edited" /></TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Meera Iyer</TableCell>
          <TableCell className="text-right"><OutcomeScore absolute={null} done={0} total={3} /></TableCell>
          <TableCell><OutcomeRank relative={null} /></TableCell>
          <TableCell><DecisionBadge decision="not_selected" /></TableCell>
          <TableCell><MessageStatusBadge status="template" /></TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
};
