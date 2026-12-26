/** PostHog, only after a visitor says yes. Until then its code isn't fetched, nothing is sent and nothing is stored.
 *  The code is part of this site's build, without the parts that record screens, ask questions or load more scripts. */
import type { PostHog } from "posthog-js";

import { POSTHOG_HOST, POSTHOG_KEY } from "@/lib/site";

export type Choice = "yes" | "no";

const KEY = "hirevine-analytics";
/** Fired by "Cookie choices" in the footer, so the banner opens again. */
export const ASK_AGAIN = "hirevine:cookie-choices";

let client: PostHog | null = null;
let wanted = false;

export function savedChoice(): Choice | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "yes" || saved === "no" ? saved : null;
  } catch {
    return null; // storage is blocked: ask each time, and count nobody who hasn't answered
  }
}

export function saveChoice(choice: Choice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // The choice still holds until the page is closed.
  }
}

/** Resolves to whether counting is on, because a visitor can change their mind while the code loads. */
export async function start(): Promise<boolean> {
  wanted = true;
  const { posthog } = await import("posthog-js/dist/module.slim.no-external");
  if (!wanted) return false;
  if (client) {
    client.set_config({ disable_persistence: false });
    client.opt_in_capturing({ captureEventName: false });
    return true;
  }
  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    // We count pages and two links ourselves, and nothing else.
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: true,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    person_profiles: "never",
    cross_subdomain_cookie: false,
  });
  client = posthog as unknown as PostHog;
  return true;
}

/** Stops counting, and removes what PostHog stored. */
export function stop() {
  wanted = false;
  client?.opt_out_capturing();
  client?.set_config({ disable_persistence: true });
  const ours = (name: string) => /^(__)?ph_/.test(name);
  for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]!).filter(ours)) {
    document.cookie = `${name}=; path=/; max-age=0`;
  }
  for (const store of [localStorage, sessionStorage]) {
    for (const name of Object.keys(store).filter(ours)) store.removeItem(name);
  }
}

export const countPage = () => void client?.capture("$pageview");

/** Counts a click on a link. It is sent at once, because the link may lead away from the site. */
export const countClick = (event: string, link: string) =>
  void client?.capture(event, { link_url: link }, { send_instantly: true, transport: "sendBeacon" });
