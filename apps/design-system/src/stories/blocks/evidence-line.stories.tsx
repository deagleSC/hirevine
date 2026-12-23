import type { Meta, StoryObj } from "@storybook/react-vite";

import { EvidenceLine } from "@hirevine/ui/blocks/evidence-line";

const meta = {
  title: "Blocks/EvidenceLine",
  component: EvidenceLine,
  args: { children: "Built REST APIs in Python with FastAPI for payments at 3k requests a second.", source: "Resume, line 5" },
} satisfies Meta<typeof EvidenceLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const OpensItsSource: Story = { args: { href: "#resume-line-5" } };
