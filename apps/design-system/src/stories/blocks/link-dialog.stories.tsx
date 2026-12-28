import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { LinkDialog } from "@hirevine/ui/blocks/link-dialog";

const url = "https://hirevine-manager.vercel.app/sign-up#Yx3kP0aQ7vN2";

const meta = {
  title: "Blocks/Link dialog",
  component: LinkDialog,
  args: {
    link: { url, email: "founder@acme.in", subject: "Your invite to Hirevine", body: `Here is your invite: ${url}` },
    title: "Send this invitation",
    description: "Hirevine does not send this email automatically. Copy the link, or open a draft in your email application.",
    hint: "Shown only now. It works once, until Jan 7, 4:30 pm IST.",
    onClose: fn(),
  },
} satisfies Meta<typeof LinkDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A link that can't be shown again: copy it, or open it in an email to the one person it is for. */
export const Invite: Story = {
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByLabelText("Link for founder@acme.in")).toHaveValue(url);
    // The whole link has to survive the mailto address, its # included.
    await expect(body.getByRole("link", { name: "Open in email application" })).toHaveAttribute("href", expect.stringContaining(encodeURIComponent(url)));
    await userEvent.click(body.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};
