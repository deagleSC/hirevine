import { NotificationsScreen } from "@hirevine/web-core/notifications";

import { API_URL } from "../env";
import { CandidateShell, fetcher, NoteLink } from "./shell";

/** Every notification about the candidate's applications: invites, deadlines and updates. */
export function NotificationsPage() {
  return (
    <CandidateShell title="Notifications">
      <NotificationsScreen
        baseUrl={API_URL || window.location.origin}
        fetch={fetcher}
        Link={NoteLink}
        emptyText="Invites to your next steps, deadline changes and updates on your applications show up here."
      />
    </CandidateShell>
  );
}
