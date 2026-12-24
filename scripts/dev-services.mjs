// Runs the backend on your machine with hot reload: migrations, then every service in services/
// (uvicorn --reload, ports from gateway/routes.json) and the local gateway on :8080.
// Needs Postgres and the Inngest dev server: `pnpm infra:up`.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const { routes } = JSON.parse(readFileSync(new URL("../gateway/routes.json", import.meta.url), "utf8"));
// One entry per service: a service can own more than one prefix.
const services = [...new Map(routes.map((r) => [r.service, r])).values()];
const children = [];
const callbackHost = process.env.INNGEST_CALLBACK_HOST || "host.docker.internal";

function run(name, cmd, args, opts) {
  const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
  const tag = `[${name}]`.padEnd(11);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (buf) => {
      for (const line of buf.toString().split("\n").filter(Boolean)) process.stdout.write(`${tag} ${line}\n`);
    });
  }
  child.on("exit", (code) => code && console.log(`${tag} exited with ${code}`));
  children.push(child);
  return child;
}

console.log("applying migrations...");
const migrate = spawnSync("uv", ["run", "--env-file", ".env", "hirevine-migrate"], { cwd: root, stdio: "inherit" });
if (migrate.status !== 0) {
  console.error("migrations failed: is Postgres up? Run `pnpm infra:up` first.");
  process.exit(1);
}

for (const r of services) {
  const port = new URL(r.local).port;
  const prefix = r.service.toUpperCase().replace(/-/g, "_");
  run(r.service, "uv", ["run", "--env-file", "../../.env", "uvicorn", "app.main:app", "--reload", "--port", port, "--reload-dir", ".", "--reload-dir", "../../libs"], {
    cwd: `${root}services/${r.service}`,
    // The Inngest dev server runs in Docker, so it calls the service back through the host. Running the
    // Inngest binary directly instead? Set INNGEST_CALLBACK_HOST=localhost.
    env: { ...process.env, [`${prefix}_INNGEST_SERVE_ORIGIN`]: `http://${callbackHost}:${port}` },
  });
}
run("gateway", "node", ["dev.mjs"], { cwd: `${root}gateway` });

// Register each service's functions with the Inngest dev server once it answers.
async function register(r) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${r.local}/api/inngest`, { method: "PUT" });
      if (res.ok) return console.log(`[${r.service}]`.padEnd(11), "registered with Inngest");
    } catch {
      /* not up yet */
    }
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  console.log(`[${r.service}]`.padEnd(11), "could not register with Inngest (is `pnpm infra:up` running?)");
}
for (const r of services) void register(r);

const stop = () => {
  for (const c of children) c.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
