"use client";

import { Button } from "@hirevine/ui/components/button";
import Link from "next/link";
import { useEffect, useState } from "react";

import { ASK_AGAIN, count, saveChoice, savedChoice, start, stop, type Choice } from "@/lib/analytics";
import { GA_ID, LINKS } from "@/lib/site";

/** The links worth counting, and the event each one sends. */
const COUNTED: Record<string, string> = {
  [LINKS.contactUs]: "contact_us_click",
  [LINKS.managerSignIn]: "sign_in_click",
  [LINKS.candidateSignIn]: "sign_in_click",
};

/** Asks before counting visits, and counts them after a yes. Without an ID there is nothing to ask about. */
export function SiteAnalytics() {
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!GA_ID) return;
    const saved = savedChoice();
    if (saved === "yes") start(GA_ID);
    setAsking(saved === null);

    const ask = () => setAsking(true);
    const click = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.("a[href]")?.getAttribute("href")?.split("?")[0];
      const event = href && COUNTED[href];
      if (event) count(GA_ID, event, { link_url: href });
    };
    window.addEventListener(ASK_AGAIN, ask);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener(ASK_AGAIN, ask);
      document.removeEventListener("click", click, true);
    };
  }, []);

  function choose(choice: Choice) {
    saveChoice(choice);
    if (choice === "yes") start(GA_ID);
    else stop(GA_ID);
    setAsking(false);
  }

  if (!asking) return null;
  return (
    <section aria-label="Cookies" className="lifted fixed inset-x-4 bottom-4 z-40 flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm sm:right-auto sm:max-w-sm">
      <p>
        May we count visits with Google Analytics? It sets cookies, and nothing loads unless you accept.{" "}
        <Link href="/privacy#cookies" className="font-medium text-link hover:opacity-80">How we use them</Link>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-11" onClick={() => choose("no")}>Decline</Button>
        <Button variant="outline" className="h-11" onClick={() => choose("yes")}>Accept</Button>
      </div>
    </section>
  );
}

export function CookieChoices() {
  if (!GA_ID) return null;
  return (
    <button type="button" className="flex min-h-11 cursor-pointer items-center hover:text-foreground" onClick={() => window.dispatchEvent(new Event(ASK_AGAIN))}>
      Cookie choices
    </button>
  );
}
