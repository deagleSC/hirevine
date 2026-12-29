import { NotificationsScreen } from "@hirevine/web-core/notifications";

import { API_URL } from "../env";
import { CandidateShell, fetcher, NoteLink } from "./shell";

/** Every notification about the candidate's applications: invites, deadlines and updates. */
export function NotificationsPage() {
  return (
    <NotificationsScreen
      baseUrl={API_URL || window.location.origin}
      fetch={fetcher}
      Link={NoteLink}
      emptyText="Invitations to your next steps, deadline changes and application updates appear here."
    >
      {({ controls, list }) => <CandidateShell title="Notifications" full head={{ end: controls }}>{list}</CandidateShell>}
    </NotificationsScreen>
  );
}
