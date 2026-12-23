import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useRef } from "react";

import { api } from "../api";
import { BuilderChat } from "../components/builder-chat";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

/** New listing: the assistant drafts the listing and pipeline from a pasted JD, then the editor opens
 *  with the canvas beside the same conversation. */
export function NewListingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const thread = useRef<Promise<string> | null>(null);

  const threadId = useCallback(() => {
    thread.current ??= unwrap(api.POST("/v1/builder/threads", { body: {} })).then((t) => t.id);
    thread.current.catch(() => (thread.current = null));
    return thread.current;
  }, []);

  return (
    <ManagerShell title="New listing" crumbs={[{ title: "Listings", href: "/" }]} fill>
      <BuilderChat
        threadId={threadId}
        onTurnFinished={(created) => {
          if (!created) return;
          void queryClient.invalidateQueries({ queryKey: ["listings"] });
          void navigate({ to: "/listings/$listingId", params: { listingId: created.listing_id } });
        }}
      />
    </ManagerShell>
  );
}
