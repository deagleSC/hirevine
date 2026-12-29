"use client";

import { Button } from "@hirevine/ui/components/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ASK_AGAIN, countClick, countPage, saveChoice, savedChoice, start, stop, type Choice } from "@/lib/analytics";
import { LINKS, POSTHOG_KEY } from "@/lib/site";

/** The links worth counting, and the event each one sends. */
const COUNTED: Record<string, string> = {
  [LINKS.requestAccess]: "contact_us_click",
  [LINKS.managerSignIn]: "sign_in_click",
  [LINKS.candidateSignIn]: "sign_in_click",
};

/** Asks before counting visits, and counts them after a yes. Without a key there is nothing to ask about. */
export function SiteAnalytics() {
  const [asking, setAsking] = useState(false);
  const [counting, setCounting] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (counting) countPage();
  }, [counting, pathname]);

  useEffect(() => {
    if (!POSTHOG_KEY) return;
    const saved = savedChoice();
    if (saved === "yes") void start().then(setCounting);
    setAsking(saved === null);

    const ask = () => setAsking(true);
    const click = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.("a[href]")?.getAttribute("href")?.split("?")[0];
      const event = href && COUNTED[href];
      if (event) countClick(event, href);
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
    if (choice === "yes") void start().then(setCounting);
    else {
      stop();
      setCounting(false);
    }
    setAsking(false);
  }

  if (!asking) return null;
  return (
    <section aria-label="Cookies" className="lifted fixed inset-x-4 bottom-4 z-40 flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm sm:right-auto sm:max-w-sm">
      <p>
        We would like to measure visits with PostHog. It sets a cookie, and no data is sent unless you accept.{" "}
        <Link href="/privacy#cookies" className="font-medium text-link hover:opacity-80">Learn more</Link>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-11" onClick={() => choose("no")}>Decline</Button>
        <Button variant="outline" className="h-11" onClick={() => choose("yes")}>Accept</Button>
      </div>
    </section>
  );
}

export function CookieChoices() {
  if (!POSTHOG_KEY) return null;
  return (
    <button type="button" className="flex min-h-11 cursor-pointer items-center hover:text-foreground" onClick={() => window.dispatchEvent(new Event(ASK_AGAIN))}>
      Cookie choices
    </button>
  );
}
