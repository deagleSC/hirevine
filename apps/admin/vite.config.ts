import { cpSync } from "node:fs";

import { themeBeforePaint } from "@hirevine/config/theme";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

/** Puts the design system's built Storybook at /storybook, for the Docs page. Turbo builds it first, because it's a
 *  dependency of this app. In development the page links to `pnpm --filter @hirevine/design-system dev` instead. */
function componentLibrary(): Plugin {
  const at = (path: string) => new URL(path, import.meta.url);
  return {
    name: "component-library",
    apply: "build",
    closeBundle: () => cpSync(at("../design-system/storybook-static"), at("./dist/storybook"), { recursive: true }),
  };
}

// In development the app calls /v1/* on its own origin and Vite forwards it to the local gateway, so
// the refresh cookie is first-party. On Vercel, vercel.json rewrites /v1/* to the gateway the same way.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const gateway = env.GATEWAY_URL || "http://localhost:8080";
  return {
    plugins: [react(), tailwindcss(), themeBeforePaint(), componentLibrary()],
    server: { proxy: { "/v1": { target: gateway, changeOrigin: false, xfwd: true } } },
    preview: { proxy: { "/v1": { target: gateway, changeOrigin: false, xfwd: true } } },
  };
});
