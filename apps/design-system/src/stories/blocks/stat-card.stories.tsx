import type { Meta, StoryObj } from "@storybook/react-vite";
import { BriefcaseBusiness, Sparkles, Users } from "lucide-react";
import { expect, within } from "storybook/test";

import { StatCard, UsageMeter } from "@hirevine/ui/blocks/stat-card";
import { Badge } from "@hirevine/ui/components/badge";

const meta = {
  title: "Blocks/Stat card",
  component: StatCard,
  args: { label: "Listings", icon: BriefcaseBusiness, value: "1 of 2", meter: { used: 1, limit: 2, unit: "listings" }, hint: "You can publish 1 more." },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="max-w-sm">{Story()}</div>],
} satisfies Meta<typeof StatCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Room left: the bar is the brand colour and the figures are in words. */
export const WithRoom: Story = {
  play: async ({ canvasElement }) => {
    const meter = within(canvasElement).getByRole("meter");
    await expect(meter).toHaveAttribute("aria-valuetext", "1 of 2 listings");
  },
};

/** From 80% the bar turns amber and says so. */
export const NearlyUsed: Story = {
  args: { label: "AI spend today", icon: Sparkles, value: "₹1,712.40", meter: { used: 1712, limit: 2000, unit: "rupees" }, hint: undefined },
};

/** Nothing left: red, with "All used" beside the figures so colour isn't the only signal. */
export const AllUsed: Story = {
  args: { value: "2 of 2", meter: { used: 2, limit: 2, unit: "listings" }, hint: "Every listing is in use.", action: <Badge variant="outline">Free plan</Badge> },
};

/** A plain figure with no meter. */
export const Figure: Story = { args: { label: "Applicants per listing", icon: Users, value: 500, meter: undefined, hint: "Raised from the plan's 200 by Hirevine." } };

/** The meter alone, as the workspace and plan tables use it. */
export const MeterOnly: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <UsageMeter meter={{ used: 34, limit: 200, unit: "applicants" }} />
      <UsageMeter meter={{ used: 171, limit: 200, unit: "applicants" }} />
      <UsageMeter meter={{ used: 200, limit: 200, unit: "applicants" }} />
    </div>
  ),
};
