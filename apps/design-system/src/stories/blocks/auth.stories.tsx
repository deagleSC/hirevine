import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { AuthForm, NewPasswordForm } from "@hirevine/ui/blocks/auth-form";
import { AuthLayout } from "@hirevine/ui/blocks/auth-layout";

const meta = {
  title: "Blocks/Auth",
  component: AuthForm,
  parameters: { layout: "fullscreen" },
  args: { mode: "sign-in", title: "Welcome back", description: "Sign in with your email and password.", onSubmit: () => {} },
  render: (args) => (
    <AuthLayout tagline={["Every applicant assessed.", "Every decision explained."]}>
      <AuthForm {...args} />
    </AuthLayout>
  ),
} satisfies Meta<typeof AuthForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignIn: Story = {};
export const CandidateSignUp: Story = {
  args: { mode: "sign-up", title: "Create your account", description: "Apply for roles and follow every step in one place." },
};
export const WithError: Story = { args: { error: "The email or password is not right" } };
export const Validation: Story = {
  args: { mode: "sign-up", title: "Create your account" },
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
  args: { mode: "sign-up", email: "founder@acme.in", title: "Bring Acme to Hirevine", description: "You'll be its first admin, with 5 listings to publish." },
};
export const NewPassword: Story = {
  render: () => (
    <AuthLayout tagline={["Every applicant assessed.", "Every decision explained."]}>
      <NewPasswordForm error={null} onSubmit={() => {}} />
    </AuthLayout>
  ),
};
