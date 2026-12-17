// Shared flat ESLint config. Usage in an app's eslint.config.mjs:
//   import { config } from "@hirevine/config/eslint";
//   export default config({ next: true, candidateApp: true });
// candidateApp keeps heavy manager-only libraries out of the candidate app (mid-range phones on 4G).
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export function config({ next = false, candidateApp = false } = {}) {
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
