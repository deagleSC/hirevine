// Creates one local test account per role (manager with workspace "Acme", candidate, admin).
// Safe to run again: accounts that exist are skipped. Refused unless APP_ENV is local or test.
import { spawnSync } from "node:child_process";

const root = new URL("..", import.meta.url).pathname;
const r = spawnSync("uv", ["run", "--env-file", "../../.env", "python", "-m", "app.cli", "seed"], {
  cwd: `${root}services/identity`,
  stdio: "inherit",
});
process.exit(r.status ?? 1);
