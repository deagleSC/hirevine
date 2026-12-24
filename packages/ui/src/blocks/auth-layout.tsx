import type { ReactNode } from "react";

import { HirevineLogo, HirevineMark } from "./hirevine-mark";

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
        <div className="flex justify-center lg:justify-start">
          <a href={homeHref} className="rounded-md lg:hidden" aria-label="Hirevine home">
            <HirevineLogo />
          </a>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
