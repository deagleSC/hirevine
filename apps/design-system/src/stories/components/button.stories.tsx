import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@hirevine/ui/components/button";
import { ButtonGroup } from "@hirevine/ui/components/button-group";
import { HoldButton } from "@hirevine/ui/components/hold-button";

const meta = {
  title: "Components/Button",
  component: Button,
  args: { children: "Publish listing" },
  argTypes: {
    variant: { control: "select", options: ["default", "secondary", "outline", "ghost", "destructive", "attention", "link"] },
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
      <Button variant="secondary">Selected filter</Button>
      <Button variant="outline">Preview</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="destructive">
        <Trash2 aria-hidden /> Delete
      </Button>
      <Button variant="link">View pipeline</Button>
    </div>
  ),
};
const removed = fn();
const quick = userEvent.setup({ delay: null });

/** For the last step of something hard to undo. It fills while held and acts when full; letting go cancels. */
export const HoldToConfirm: Story = {
  render: () => <HoldButton action="Remove member" icon={<Trash2 aria-hidden />} onConfirm={removed} />,
  play: async ({ canvasElement }) => {
    removed.mockClear();
    const button = within(canvasElement).getByRole("button", { name: "Hold to remove member" });
    // A short press does nothing.
    await quick.click(button);
    await expect(removed).not.toHaveBeenCalled();
    // Held with the keyboard until it is full.
    button.focus();
    await quick.keyboard("{Enter>}");
    await waitFor(() => expect(removed).toHaveBeenCalledTimes(1), { timeout: 2000 });
    await quick.keyboard("{/Enter}");
    await expect(removed).toHaveBeenCalledTimes(1);
  },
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
