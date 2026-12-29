import { NotificationsScreen } from "@hirevine/web-core/notifications";

import { API_URL } from "../env";
import { fetcher, ManagerShell, NoteLink } from "./shell";

/** Every notification for the workspace. Routine news is rolled up per listing while unread. */
export function NotificationsPage() {
  return (
    <NotificationsScreen
      baseUrl={API_URL || window.location.origin}
      fetch={fetcher}
      Link={NoteLink}
      emptyText="New applications, scores and items requiring your attention appear here."
    >
      {({ controls, list }) => <ManagerShell title="Notifications" full head={{ end: controls }}>{list}</ManagerShell>}
    </NotificationsScreen>
  );
}
