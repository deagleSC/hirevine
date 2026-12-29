import type { ReactNode } from "react";

import { HirevineLogo, HirevineMark } from "./hirevine-mark";
import { ThemeToggle } from "./theme-toggle";

/** What an app is for, in two short sentences. The second one is quieter. */
export type Tagline = readonly [string, string];

/** Full-screen sign-in layout: a quiet panel with the mark on the left, the form on the right, and the way to the other
 *  form at the top. Tablet and mobile show the form only. */
export function AuthLayout({ tagline, action, children, homeHref = "/" }: { tagline: Tagline; action?: ReactNode; children: ReactNode; homeHref?: string }) {
  const home = (
    <a href={homeHref} className="flex min-h-11 items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Hirevine home">
      <HirevineLogo />
    </a>
  );
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside aria-label="About Hirevine" className="hidden flex-col justify-between bg-muted px-10 py-8 lg:flex">
        <div className="self-start">{home}</div>
        <HirevineMark size={160} className="self-center" />
        <p className="font-heading text-xl font-medium">
          <span className="block">{tagline[0]}</span>
          <span className="block text-muted-foreground">{tagline[1]}</span>
        </p>
      </aside>
      <main className="flex flex-col gap-4 px-6 py-6 md:px-10 md:py-8">
        <div className="flex min-h-11 items-center gap-2">
          <div className="lg:hidden">{home}</div>
          {/* Signed out there is no user menu, so the theme is here. */}
          <ThemeToggle className="ml-auto" />
          {action}
        </div>
        <div className="flex flex-1 items-center justify-center pb-11">
          <div className="motion-page w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
