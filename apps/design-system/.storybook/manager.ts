import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

// The gallery's own frame is dark, like the apps it documents. The toolbar still switches the stories to light.
addons.setConfig({
  theme: create({ base: "dark", brandTitle: "Hirevine design system", appBg: "#1A1A1A", appContentBg: "#1A1A1A", barBg: "#1A1A1A", colorSecondary: "#C94C1F" }),
});
