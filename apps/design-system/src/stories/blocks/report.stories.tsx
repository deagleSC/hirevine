import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { ReportBody } from "@hirevine/ui/blocks/report";

// A saved organisation report: figures, charts and tables on one page, without cards, so it prints as it reads.

const meta = {
  title: "Blocks/Report",
  component: ReportBody,
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-5xl">{Story()}</div>],
} satisfies Meta<typeof ReportBody>;
export default meta;
type Story = StoryObj<typeof meta>;

const EMPTY = { figures: [], funnel: [], applications_per_day: [], scores: [], tables: [], notes: [] };

export const HiringSummary: Story = {
  args: {
    titles: { l1: "Senior Backend Engineer, Payments" },
    content: {
      ...EMPTY,
      figures: [
        { key: "applications", label: "Applications received", value: 48, unit: "count", previous: 31, hint: null },
        { key: "first_decision", label: "Median time to first decision", value: 52.8, unit: "hours", previous: null, hint: "From applying to the resume decision" },
        { key: "agreement", label: "AI agreement rate", value: 0.875, unit: "percent", previous: 0.875, hint: null },
      ],
      funnel: [
        { key: "applied", label: "Applied", count: 48 },
        { key: "resume_analysis:completed", label: "Completed resume analysis", count: 46 },
        { key: "shortlisted", label: "Shortlisted", count: 3 },
      ],
      tables: [
        {
          key: "listings",
          title: "Activity by listing",
          description: "Listings that were open or active in the period.",
          columns: [
            { key: "listing", label: "Listing", unit: "listing" },
            { key: "published", label: "Published", unit: "date" },
            { key: "applications", label: "Applications", unit: "count" },
          ],
          rows: [["l1", "2026-12-01", 48]],
        },
      ],
      notes: ["Hirevine records shortlists, not signed offers, so this report counts shortlisted candidates and not hires."],
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(page.getByText("2.2 days")).toBeVisible();
    await expect(page.getByText("31 in the previous period")).toBeVisible();
    await expect(page.getByText("No change from previous period")).toBeVisible();
    // Rows fade in.
    await waitFor(() => expect(page.getByRole("cell", { name: "Senior Backend Engineer, Payments" })).toBeVisible());
  },
};

export const NothingYet: Story = {
  args: {
    titles: {},
    content: { ...EMPTY, tables: [{ key: "stages", title: "Stage by stage", description: "Where candidates drop off.", columns: [{ key: "stage", label: "Stage", unit: "text" }], rows: [] }], notes: ["Follows the people who applied in the period."] },
  },
};
