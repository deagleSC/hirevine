// Creates an admin account (admins never sign up through the API).
//   pnpm create-admin admin@example.com "Ops team"
// The password is prompted for, or read from HIREVINE_ADMIN_PASSWORD.
import { spawnSync } from "node:child_process";

const [email, name = "Admin"] = process.argv.slice(2);
if (!email) {
  console.error('usage: pnpm create-admin <email> ["Display name"]');
  process.exit(1);
}
const root = new URL("..", import.meta.url).pathname;
const r = spawnSync("uv", ["run", "--env-file", "../../.env", "python", "-m", "app.cli", "create-admin", "--email", email, "--name", name], {
  cwd: `${root}services/identity`,
  stdio: "inherit",
});
process.exit(r.status ?? 1);
