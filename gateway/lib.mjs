// Shared by the Vercel build (build.mjs) and the local gateway (dev.mjs), so both route the same way.
import { readFileSync } from "node:fs";

export const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "DENY",
};

export function loadRoutes(env = process.env, { local = false } = {}) {
  const { routes } = JSON.parse(readFileSync(new URL("./routes.json", import.meta.url), "utf8"));
  return routes.map((r) => {
    const target = env[r.env] || (local ? r.local : "");
    if (!target) throw new Error(`${r.env} is not set (the ${r.service} service URL)`);
    return { ...r, target: target.replace(/\/$/, "") };
  });
}

export function match(routes, path) {
  if (path === "/internal" || path.startsWith("/internal/")) return null;
  return routes.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`)) ?? null;
}

// Vercel Build Output API v3 config: block /internal, add headers, rewrite each prefix to its service.
export function vercelConfig(routes) {
  return {
    version: 3,
    routes: [
      { src: "/internal(?:/.*)?", status: 404, dest: "/404.json" },
      { src: "/.*", headers: SECURITY_HEADERS, continue: true },
      { src: "/healthz", dest: "/healthz.json" },
      ...routes.map((r) => ({ src: `${r.prefix}(/.*)?`, dest: `${r.target}${r.prefix}$1` })),
      { handle: "filesystem" },
      { src: "/.*", status: 404, dest: "/404.json" },
    ],
    overrides: { "404.json": { contentType: "application/problem+json" } }, // like every other error
  };
}
