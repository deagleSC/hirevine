import { PreferencesPanel } from "@hirevine/ui/blocks/preferences";

import { ManagerShell } from "./shell";

/** Theme, motion and confirmations, opened from the user menu. */
export function PreferencesPage() {
  return (
    <ManagerShell title="User preferences">
      <PreferencesPanel />
    </ManagerShell>
  );
}
