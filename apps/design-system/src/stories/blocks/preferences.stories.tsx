import type { Meta, StoryObj } from "@storybook/react-vite";
import { ThemeProvider } from "next-themes";
import { expect, userEvent, within } from "storybook/test";

import { PreferencesPanel } from "@hirevine/ui/blocks/preferences";

/** The page behind "User preferences" in the user menu, the same in every app. A choice applies at once and is kept in
 *  this browser. Here the toolbar sets the theme, so choosing one does nothing. */
const meta = {
  title: "Blocks/Preferences",
  component: PreferencesPanel,
  decorators: [(Story) => <ThemeProvider attribute="data-story-theme" defaultTheme="dark"><Story /></ThemeProvider>],
} satisfies Meta<typeof PreferencesPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const single = canvas.getByRole("radio", { name: "Single press" });
    await userEvent.click(single);
    await expect(single).toBeChecked();
    await userEvent.click(canvas.getByRole("radio", { name: "Press and hold" }));
    await expect(single).not.toBeChecked();
  },
};
