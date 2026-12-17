import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

// Admins never sign up through the API, so the journey creates one with the identity CLI.
export default async function globalSetup() {
  const email = `admin-${Date.now()}@example.com`;
  const password = "admin password for e2e";
  execFileSync("pnpm", ["create-admin", email, "E2E Admin"], {
    cwd: "..",
    env: { ...process.env, HIREVINE_ADMIN_PASSWORD: password },
    stdio: "inherit",
  });
  writeFileSync(new URL("./.admin.json", import.meta.url), JSON.stringify({ email, password }));
}
