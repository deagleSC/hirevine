import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, Plus, Trash2 } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { ButtonGroup } from "@hirevine/ui/components/button-group";

const meta = {
  title: "Components/Button",
  component: Button,
  args: { children: "Publish listing" },
  argTypes: {
    variant: { control: "select", options: ["default", "secondary", "outline", "ghost", "destructive", "link"] },
    size: { control: "select", options: ["xs", "sm", "default", "lg"] },
  },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button>Publish listing</Button>
      <Button variant="secondary">Save draft</Button>
      <Button variant="selected">Selected filter</Button>
      <Button variant="outline">Preview</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="destructive">
        <Trash2 aria-hidden /> Delete
      </Button>
      <Button variant="link">View pipeline</Button>
    </div>
  ),
};
export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button>Default</Button>
      <Button size="lg">
        Next <ArrowRight aria-hidden />
      </Button>
      <Button size="icon" aria-label="Add">
        <Plus aria-hidden />
      </Button>
    </div>
  ),
};
export const Disabled: Story = { args: { disabled: true } };
export const Group: Story = {
  render: () => (
    <ButtonGroup aria-label="View">
      <Button variant="outline">Chat</Button>
      <Button variant="outline">Form</Button>
      <Button variant="outline">Canvas</Button>
    </ButtonGroup>
  ),
};
