import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

// The gallery's own frame is dark, like the apps it documents. The toolbar still switches the stories to light.
addons.setConfig({
  theme: create({ base: "dark", brandTitle: "Hirevine design system", appBg: "#222325", appContentBg: "#222325", barBg: "#222325", colorSecondary: "#C94C1F" }),
});
