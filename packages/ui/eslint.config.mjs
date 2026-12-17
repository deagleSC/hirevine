import { config } from "@hirevine/config/eslint";

export default [
  ...config(),
  {
    // AI Elements are copied from the registry as they ship (docs/design-system): keep them unchanged
    // so later registry updates diff cleanly, and relax the rules their upstream code breaks.
    files: ["src/ai-elements/**"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "react-hooks/exhaustive-deps": "off",
    },
  },
];
