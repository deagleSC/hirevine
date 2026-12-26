import Link from "next/link";

import { CookieChoices } from "@/components/site-analytics";
import { CONTAINER, FOOTER } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 text-sm text-muted-foreground`}>
        <p>© {new Date().getFullYear()} Hirevine · In preview</p>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 max-sm:order-last max-sm:w-full sm:ml-auto">
          {FOOTER.map((l) => (
            <Link key={l.href} href={l.href} className="flex min-h-11 items-center hover:text-foreground">
              {l.label}
            </Link>
          ))}
          <CookieChoices />
        </nav>
      </div>
    </footer>
  );
}
