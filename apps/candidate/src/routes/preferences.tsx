import { PreferencesPanel } from "@hirevine/ui/blocks/preferences";

import { CandidateShell } from "./shell";

/** Theme, motion and confirmations, opened from the user menu. */
export function PreferencesPage() {
  return (
    <CandidateShell title="User preferences">
      <PreferencesPanel />
    </CandidateShell>
  );
}
