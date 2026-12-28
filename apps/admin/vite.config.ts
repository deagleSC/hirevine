import { themeBeforePaint } from "@hirevine/config/theme";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// In development the app calls /v1/* on its own origin and Vite forwards it to the local gateway, so
// the refresh cookie is first-party. On Vercel, vercel.json rewrites /v1/* to the gateway the same way.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const gateway = env.GATEWAY_URL || "http://localhost:8080";
  return {
    plugins: [react(), tailwindcss(), themeBeforePaint()],
    server: { proxy: { "/v1": { target: gateway, changeOrigin: false, xfwd: true } } },
    preview: { proxy: { "/v1": { target: gateway, changeOrigin: false, xfwd: true } } },
  };
});
