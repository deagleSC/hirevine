// Vercel build for the gateway project: writes .vercel/output (Build Output API v3) from routes.json
// and the service URLs in the project's environment variables (IDENTITY_URL, TEMPLATE_URL, ...).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { loadRoutes, vercelConfig } from "./lib.mjs";

const out = new URL("./.vercel/output/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("static/", out), { recursive: true });
const routes = loadRoutes();
writeFileSync(new URL("config.json", out), JSON.stringify(vercelConfig(routes), null, 2));
writeFileSync(new URL("static/healthz.json", out), JSON.stringify({ status: "ok", service: "gateway" }));
writeFileSync(new URL("static/404.json", out), JSON.stringify({ type: "about:blank", status: 404, code: "not_found", title: "Not found" }));
console.log(`gateway: ${routes.length} route(s) -> ${routes.map((r) => `${r.prefix} => ${r.target}`).join(", ")}`);
