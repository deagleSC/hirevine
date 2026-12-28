import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";

/** Holds a button until it acts: a destructive action isn't set off by a click. */
async function hold(button: HTMLElement) {
  button.focus();
  await userEvent.keyboard("{Enter>}");
  await new Promise((done) => setTimeout(done, 1000));
  await userEvent.keyboard("{/Enter}");
}

const meta = {
  title: "Blocks/Reason dialog",
  component: ReasonDialog,
  args: {
    trigger: <Button variant="outline" size="sm">Hide</Button>,
    title: "Hide Senior Backend Engineer?",
    description: "It leaves the job board and its page stops taking applications. The hiring team is told, with your reason.",
    confirmLabel: "Hide listing",
    destructive: true,
    onConfirm: fn(async () => undefined),
  },
} satisfies Meta<typeof ReasonDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Every admin action asks why; the confirm button waits for a reason of three letters or more. */
export const NeedsAReason: Story = {
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Hide" }));
    const confirm = await body.findByRole("button", { name: "Hold to hide listing" });
    await expect(confirm).toBeDisabled();
    await userEvent.type(body.getByLabelText("Reason"), "Asks candidates for a fee");
    await expect(confirm).toBeEnabled();
    await hold(confirm);
    await waitFor(() => expect(args.onConfirm).toHaveBeenCalledWith("Asks candidates for a fee"));
  },
};

/** A refused action keeps the dialog open with the service's message. */
export const Refused: Story = {
  args: { onConfirm: fn(async () => Promise.reject(new Error("You can't change your own account here"))) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Hide" }));
    await userEvent.type(await body.findByLabelText("Reason"), "Testing");
    await hold(body.getByRole("button", { name: "Hold to hide listing" }));
    await expect(await body.findByText("You can't change your own account here")).toBeVisible();
  },
};

/** Extra fields go above the reason: here, the listings to grant. */
export const WithFields: Story = {
  args: { trigger: <Button size="sm">Adjust listing quota</Button>, title: "Adjust listing quota", description: "Adds to this workspace's quota straight away.", confirmLabel: "Grant 1", destructive: false },
  render: function Render(args) {
    const [n, setN] = useState("1");
    return (
      <ReasonDialog {...args} confirmLabel={`Grant ${n}`}>
        <Field>
          <FieldLabel htmlFor="grant-n">Listings</FieldLabel>
          <Input id="grant-n" type="number" value={n} onChange={(e) => setN(e.target.value)} />
          <FieldDescription>Between -50 and 50.</FieldDescription>
        </Field>
      </ReasonDialog>
    );
  },
};
