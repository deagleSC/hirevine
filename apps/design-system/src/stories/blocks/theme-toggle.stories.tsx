import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ThemeToggle } from "@hirevine/ui/blocks/theme-toggle";

/** Light or dark in one press, where there is no user menu: the marketing site's header, the sign-in screens and the
 *  public job board. Signed in, User preferences offers Light, Dark and System (Blocks/Preferences). It shows a moon in dark
 *  and a sun in light. Here the toolbar sets the theme, so pressing it does nothing. */
const meta = { title: "Blocks/Theme toggle", component: ThemeToggle } satisfies Meta<typeof ThemeToggle>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    // 44px, so it can be tapped on a phone.
    const box = within(canvasElement).getByRole("button", { name: "Toggle dark mode" }).getBoundingClientRect();
    await expect(box.height).toBeGreaterThanOrEqual(44);
  },
};
