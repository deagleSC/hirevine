// Runs every Python test suite: each service from its own folder (they all use an `app` package),
// then the shared libraries and the scripts. Needs Postgres (`pnpm infra:up`); set TEST_ADMIN_DATABASE_URL otherwise.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const suites = [
  ...readdirSync(`${root}libs`).filter((d) => existsSync(`${root}libs/${d}/tests`)).map((d) => `libs/${d}`),
  ...readdirSync(`${root}services`).filter((d) => existsSync(`${root}services/${d}/tests`)).map((d) => `services/${d}`),
  "scripts",
];
let failed = [];
for (const suite of suites) {
  console.log(`\n== ${suite}`);
  const r = spawnSync("uv", ["run", "pytest", "-q", ...process.argv.slice(2)], { cwd: `${root}${suite}`, stdio: "inherit" });
  if (r.status !== 0) failed.push(suite);
}
if (failed.length) {
  console.error(`\nfailed: ${failed.join(", ")}`);
  process.exit(1);
}
