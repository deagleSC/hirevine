import { useNavigate } from "@tanstack/react-router";

import type { SupportTopic } from "@hirevine/ui/blocks/support";
import { SupportRequestScreen, SupportScreen } from "@hirevine/web-core/support";

import { api } from "../api";
import { ManagerShell, NoteLink } from "./shell";

const TOPICS: SupportTopic[] = ["account", "listings", "application", "problem", "data", "other"];

/** Contact support: write to Hirevine, and see every request so far. */
export function SupportPage({ topic }: { topic?: SupportTopic }) {
  const navigate = useNavigate();
  return (
    <ManagerShell title="Contact support">
      <SupportScreen
        api={api}
        topics={TOPICS}
        topic={topic}
        Link={NoteLink}
        onSent={(requestId) => void navigate({ to: "/support/$requestId", params: { requestId } })}
      />
    </ManagerShell>
  );
}

/** One support request and its replies. */
export function SupportRequestPage({ requestId }: { requestId: string }) {
  return (
    <ManagerShell title="Support request" full crumbs={[{ title: "Contact support", href: "/support" }]}>
      <SupportRequestScreen api={api} requestId={requestId} />
    </ManagerShell>
  );
}
