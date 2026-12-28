import { useEffect } from "react";

import { useSidebar } from "@hirevine/ui/components/sidebar";

// Each page mounts its own shell, so what the manager did with the sidebar is kept here while they move between
// one listing's pages.
type Visit = { listingId: string; open: boolean; folded: boolean };
let visit: Visit | null = null;

/** The sidebar as the current visit to a listing left it. Open on every other page. */
export function sidebarFor(listingId: string | undefined): Pick<Visit, "open"> {
  if (!listingId) return { open: true };
  if (visit?.listingId !== listingId) visit = { listingId, open: true, folded: false };
  return visit;
}

export function forgetSidebar() {
  visit = null;
}

/** A listing's pages need the width: folds the app sidebar to icons once, when the listing opens. The manager can
 *  reopen it, and it then stays open across that listing's pages. Rendered inside the shell, which holds the
 *  sidebar's provider. */
export function FoldSidebar({ listingId }: { listingId: string }) {
  const { setOpen } = useSidebar();
  useEffect(() => {
    if (visit?.listingId !== listingId || visit.folded) return;
    visit.folded = true;
    setOpen(false);
  }, [listingId, setOpen]);
  return null;
}
