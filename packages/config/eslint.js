// Shared flat ESLint config. Usage in an app's eslint.config.mjs:
//   import { config } from "@hirevine/config/eslint";
//   export default config({ next: true, candidateApp: true });
// candidateApp keeps heavy manager-only libraries out of the candidate app (mid-range phones on 4G).
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// Colours and text sizes come from the tokens in packages/ui/src/styles/globals.css.
const RAW_COLOUR = "\\b(?:bg|text|border|ring|fill|stroke|from|via|to|shadow|outline|divide)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}|white|black|\\[(?:#|rgb|hsl|oklch))";
const ONE_OFF_SIZE = "\\btext-\\[[0-9.]+(?:px|rem|em)\\]";
// Links are orange and dim on hover; nothing is underlined (docs/design-system).
const UNDERLINE = "(?:^|[\\s:])underline(?=\\s|$)";
const tokenRules = [
  { pattern: RAW_COLOUR, message: "Use a colour token (bg-success, text-muted-foreground), not a raw colour." },
  { pattern: ONE_OFF_SIZE, message: "Use a type role (type-page, type-section, type-label) or a standard size." },
  { pattern: UNDERLINE, message: "Links are never underlined, on hover either. Use text-link hover:opacity-80." },
].flatMap(({ pattern, message }) => [
  { selector: `Literal[value=/${pattern}/]`, message },
  { selector: `TemplateElement[value.raw=/${pattern}/]`, message },
]);

export function config({ next = false, candidateApp = false, tokens = true } = {}) {
  return tseslint.config(
    { ignores: [".next/**", "test-results/**", "playwright-report/**", "node_modules/**", "dist/**", "storybook-static/**", "**/schema.d.ts", "**/routeTree.gen.ts", "next-env.d.ts", ".vercel/**"] },
    ...tseslint.configs.recommended,
    {
      plugins: { "react-hooks": reactHooks },
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
        "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
        // The apps never talk to vendors directly; every read and write goes through the gateway.
        "no-restricted-imports": ["error", { paths: [{ name: "@supabase/supabase-js", message: "Apps call the API gateway, never Supabase." }] }],
      },
    },
    ...(tokens
      ? [
          {
            // Vendored shadcn and AI Elements parts keep their upstream classes.
            ignores: ["src/components/**", "src/ai-elements/**"],
            rules: { "no-restricted-syntax": ["error", ...tokenRules] },
          },
        ]
      : []),
    ...(next
      ? [
          {
            plugins: { "@next/next": nextPlugin },
            rules: { ...nextPlugin.configs.recommended.rules, ...nextPlugin.configs["core-web-vitals"].rules },
          },
        ]
      : []),
    ...(candidateApp
      ? [
          {
            rules: {
              "no-restricted-imports": [
                "error",
                {
                  paths: [{ name: "@supabase/supabase-js", message: "Apps call the API gateway, never Supabase." }],
                  patterns: [
                    {
                      group: ["@xyflow/*", "reactflow", "recharts", "recharts/*"],
                      message: "Keep the candidate app light: no React Flow or Recharts.",
                    },
                  ],
                },
              ],
            },
          },
        ]
      : []),
  );
}
