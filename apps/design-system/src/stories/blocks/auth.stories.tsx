import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { AuthForm, NewPasswordForm } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout } from "@hirevine/ui/blocks/auth-layout";

const meta = {
  title: "Blocks/Auth",
  component: AuthForm,
  parameters: { layout: "fullscreen" },
  args: { mode: "sign-in", title: "Sign in to Hirevine", description: "For hiring managers and their teams.", onSubmit: () => {} },
  render: (args) => (
    <AuthLayout tagline="Hiring that shows its work.">
      <AuthForm {...args} />
    </AuthLayout>
  ),
} satisfies Meta<typeof AuthForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignIn: Story = {};
export const ManagerSignUp: Story = {
  args: { mode: "sign-up", withWorkspace: true, title: "Create your hiring account", description: "Free for 2 listings." },
};
export const WithError: Story = { args: { error: "The email or password is not right" } };
export const Validation: Story = {
  args: { mode: "sign-up", title: "Create your candidate account" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "not-an-email");
    await userEvent.type(canvas.getByLabelText("Password"), "short");
    await userEvent.click(canvas.getByRole("button", { name: "Create account" }));
    await expect(await canvas.findByText("Enter a valid email address")).toBeInTheDocument();
    await expect(canvas.getByText("Use at least 8 characters")).toBeInTheDocument();
  },
};
/** From an invite: the account can only use the address the invite was sent to. */
export const Invited: Story = {
  args: { mode: "sign-up", withWorkspace: true, email: "founder@acme.in", title: "You're invited to Hirevine", description: "Create your hiring account and get 5 listings on top of the free plan's." },
};
export const NewPassword: Story = {
  render: () => (
    <AuthLayout tagline="Hiring that shows its work.">
      <NewPasswordForm error={null} onSubmit={() => {}} />
    </AuthLayout>
  ),
};
