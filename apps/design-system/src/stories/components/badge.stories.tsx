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
export const Categories: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="violet">
        <Sparkles aria-hidden /> AI screened
      </Badge>
      <Badge variant="teal">Take-home</Badge>
      <Badge variant="rose">Interview</Badge>
      <Badge variant="secondary">Secondary</Badge>
      <Badge variant="outline">Outline</Badge>
    </div>
  ),
};
