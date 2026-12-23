import { lazy, useState, type ComponentType } from "react";

/** A page whose code is downloaded when it's first opened. Once `preload` has run, opening it shows the page
 *  straight away instead of the loading screen. */
function page<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | undefined;
  const get = async () => (ready ??= await load());
  const Lazy = lazy(async () => ({ default: await get() })) as unknown as ComponentType<P>;
  function Page(props: P) {
    // Picked once: switching components while the page is open would start it again.
    const [Component] = useState(() => ready ?? Lazy);
    return <Component {...props} />;
  }
  return Object.assign(Page, { load: get, preload: () => void get().catch(() => undefined) });
}

// The builder screens carry AI Elements (Markdown rendering) and React Flow.
export const ListingEditorPage = page(() => import("../routes/listing-editor").then((m) => m.ListingEditorPage));
export const NewListingPage = page(() => import("../routes/new-listing").then((m) => m.NewListingPage));
