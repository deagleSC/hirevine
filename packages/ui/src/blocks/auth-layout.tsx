import type { ReactNode } from "react";

import { HirevineLogo, HirevineMark } from "./hirevine-mark";
import { ThemeToggle } from "./theme-toggle";

/** Full-screen sign-in layout from shadcn's login-02 block: a brand panel on the left, the form on the
 *  right. Tablet and mobile show the form only. */
export function AuthLayout({ tagline, children, homeHref = "/" }: { tagline: string; children: ReactNode; homeHref?: string }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside aria-label="About Hirevine" className="relative hidden items-center justify-center bg-gradient-to-br from-primary/15 via-primary/5 to-background p-10 lg:flex">
        <div className="flex max-w-sm flex-col items-center gap-6 text-center">
          <HirevineMark size={88} />
          <div>
            <p className="font-heading text-2xl font-semibold tracking-tight">Hirevine</p>
            <p className="mt-2 text-muted-foreground">{tagline}</p>
          </div>
        </div>
      </aside>
      <main className="flex flex-col gap-4 p-6 md:p-10">
        <div className="relative flex min-h-11 items-center justify-center">
          <a href={homeHref} className="rounded-md lg:hidden" aria-label="Hirevine home">
            <HirevineLogo />
          </a>
          {/* Signed out there is no user menu, so the theme is here. */}
          <ThemeToggle className="absolute right-0" />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="motion-page w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
