import { PreferencesPanel } from "@hirevine/ui/blocks/preferences";

import { AdminShell } from "../components/shell";

/** Theme, motion and confirmations, opened from the user menu. */
export function PreferencesPage() {
  return (
    <AdminShell title="User preferences">
      <PreferencesPanel />
    </AdminShell>
  );
}
