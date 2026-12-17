import type { Meta, StoryObj } from "@storybook/react-vite";
import { toast } from "sonner";

import { Button } from "@hirevine/ui/components/button";
import { Toaster } from "@hirevine/ui/components/sonner";

const meta = { title: "Components/Toast" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <>
      <Button variant="outline" onClick={() => toast.success("Listing published")}>
        Show toast
      </Button>
      <Toaster />
    </>
  ),
};
