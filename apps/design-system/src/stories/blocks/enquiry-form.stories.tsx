import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { EnquiryForm } from "@hirevine/ui/blocks/enquiry-form";

const meta = {
  title: "Blocks/Enquiry form",
  component: EnquiryForm,
  args: { onSubmit: async () => {} },
  render: (args) => (
    <div className="max-w-2xl">
      <EnquiryForm {...args} />
    </div>
  ),
} satisfies Meta<typeof EnquiryForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Failed: Story = { args: { error: "We couldn't send that. Try again in a minute." } };
export const Validation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Work email"), "not-an-email");
    await userEvent.click(canvas.getByRole("button", { name: "Request access" }));
    await expect(await canvas.findByText("Enter a valid email address")).toBeInTheDocument();
    await expect(canvas.getByText("Select your company size")).toBeInTheDocument();
  },
};
