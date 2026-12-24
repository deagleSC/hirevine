import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { SupportComposer, SupportForm, SupportStatusBadge, SupportThread } from "@hirevine/ui/blocks/support";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const onSubmit = fn(async () => true);

const meta = { title: "Blocks/Support" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Signed in: a topic and a message. A link can choose the topic. */
export const NewRequest: Story = {
  render: () => <SupportForm topic="listings" onSubmit={onSubmit} />,
};

/** The public site also asks who is writing. Nothing is sent until every field is right. */
export const Contact: Story = {
  render: () => <SupportForm withContact onSubmit={onSubmit} />,
  play: async ({ canvasElement }) => {
    onSubmit.mockClear();
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your name"), "Ravi");
    await userEvent.type(canvas.getByLabelText("Email"), "ravi@");
    await userEvent.click(canvas.getByRole("button", { name: "Send message" }));
    await expect(await canvas.findByText("Enter a valid email address")).toBeVisible();
    await expect(canvas.getByText("Choose what it's about")).toBeVisible();
    await expect(canvas.getByText("Write your message")).toBeVisible();
    await expect(onSubmit).not.toHaveBeenCalled();
  },
};

/** What was typed stays when sending fails. */
export const Failed: Story = {
  render: () => <SupportForm topic="problem" error="We couldn't reach Hirevine. Check your connection and try again." onSubmit={fn(async () => false)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Message"), "The page is blank");
    await userEvent.click(canvas.getByRole("button", { name: "Send message" }));
    await expect(canvas.getByLabelText("Message")).toHaveValue("The page is blank");
  },
};

export const Statuses: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <SupportStatusBadge status="open" />
      <SupportStatusBadge status="answered" />
      <SupportStatusBadge status="resolved" />
    </div>
  ),
};

/** As an admin reads it: their side is neutral, and a note is dashed and labelled. */
export const Conversation: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <SupportThread
        now={NOW}
        messages={[
          { id: "1", author: "Asha Rao", body: "We've used both listings.\n\nCan we have two more?", created_at: "2026-12-24T08:00:00Z" },
          { id: "2", author: "ops@example.com", body: "Pilot customer. Grant them.", created_at: "2026-12-24T09:00:00Z", mine: true, note: true },
          { id: "3", author: "ops@example.com", body: "Done. You can publish two more now.", created_at: "2026-12-24T09:30:00Z", mine: true },
        ]}
      />
      <SupportComposer
        label="Reply"
        hint="They get a notification and read it in their app."
        actions={[
          { label: "Send reply", onSend: fn(async () => true) },
          { label: "Send and resolve", onSend: fn(async () => true) },
        ]}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const send = canvas.getByRole("button", { name: "Send reply" });
    await expect(send).toBeDisabled();
    await userEvent.type(canvas.getByLabelText("Reply"), "Anything else?");
    await userEvent.click(send);
    await expect(canvas.getByLabelText("Reply")).toHaveValue("");
  },
};
