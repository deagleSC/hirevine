import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleCheck, Clock, Sparkles, TriangleAlert, XCircle } from "lucide-react";

import { Badge } from "@hirevine/ui/components/badge";

const meta = { title: "Components/Badge", component: Badge, args: { children: "Draft" } } satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Status: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="success">
        <CircleCheck aria-hidden /> Advanced
      </Badge>
      <Badge variant="warning">
        <TriangleAlert aria-hidden /> Due soon
      </Badge>
      <Badge variant="info">
        <Clock aria-hidden /> Invited
      </Badge>
      <Badge variant="destructive">
        <XCircle aria-hidden /> Not selected
      </Badge>
    </div>
  ),
};
/** Violet marks AI. Grey is for finished states. Nothing else has a colour of its own. */
export const Quiet: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="violet">
        <Sparkles aria-hidden /> AI scored
      </Badge>
      <Badge variant="secondary">Stopped</Badge>
      <Badge variant="outline">Must-have</Badge>
    </div>
  ),
};
