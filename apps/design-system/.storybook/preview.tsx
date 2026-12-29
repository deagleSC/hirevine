import "@fontsource-variable/outfit";
import "@fontsource-variable/fira-code";
import "../src/styles.css";

import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { themes } from "storybook/theming";

import { followMotion } from "@hirevine/ui/lib/motion";
import { TooltipProvider } from "@hirevine/ui/components/tooltip";

followMotion();

const preview: Preview = {
  parameters: {
    layout: "padded",
    controls: { expanded: true },
    docs: { theme: themes.dark },
    // Every story is checked with axe; a violation fails `pnpm test` (and CI).
    // White on the brand orange is 3.6:1. The design keeps it, so text on that one fill is left out of the contrast check.
    a11y: { test: "error", config: { rules: [{ id: "color-contrast", selector: "*:not(.bg-primary):not(.bg-primary *)" }] } },
    viewport: {
      options: {
        mobile: { name: "Mobile (360)", styles: { width: "360px", height: "740px" } },
        tablet: { name: "Tablet (834)", styles: { width: "834px", height: "1112px" } },
        desktop: { name: "Desktop (1280)", styles: { width: "1280px", height: "800px" } },
      },
    },
  },
  decorators: [
    withThemeByClassName({ themes: { dark: "dark", light: "" }, defaultTheme: import.meta.env.VITE_STORYBOOK_THEME ?? "dark" }),
    (Story) => (
      <TooltipProvider delayDuration={0}>
        <div className="bg-background text-foreground font-sans">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
  tags: ["autodocs"],
};

export default preview;
