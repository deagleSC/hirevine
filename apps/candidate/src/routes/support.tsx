import { useNavigate } from "@tanstack/react-router";

import type { SupportTopic } from "@hirevine/ui/blocks/support";
import { SupportRequestScreen, SupportScreen } from "@hirevine/web-core/support";

import { api } from "../api";
import { CandidateShell, Link } from "./shell";

const TOPICS: SupportTopic[] = ["account", "application", "problem", "data", "other"];

/** Contact support: write to Hirevine, and see every request so far. */
export function SupportPage({ topic }: { topic?: SupportTopic }) {
  const navigate = useNavigate();
  return (
    <CandidateShell title="Contact support">
      <SupportScreen
        api={api}
        topics={TOPICS}
        topic={topic}
        Link={Link}
        onSent={(requestId) => void navigate({ to: "/support/$requestId", params: { requestId } })}
      />
    </CandidateShell>
  );
}

/** One support request and its replies. */
export function SupportRequestPage({ requestId }: { requestId: string }) {
  return (
    <CandidateShell title="Support request" full back={{ title: "Contact support", href: "/support" }}>
      <SupportRequestScreen api={api} requestId={requestId} />
    </CandidateShell>
  );
}
