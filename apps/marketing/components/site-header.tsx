"use client";

import { HirevineMark } from "@hirevine/ui/blocks/hirevine-mark";
import { ThemeToggle } from "@hirevine/ui/blocks/theme-toggle";
import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";
import { cn } from "@hirevine/ui/lib/utils";
import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { AUDIENCES, CONTAINER, HIRING, JOBSEEKERS, LINKS } from "@/lib/site";

/** Each audience signs in to its own app, and sees its own first action. */
const ACTIONS: Record<string, { signIn: string; action?: { label: string; href: string } }> = {
  [HIRING]: { signIn: LINKS.managerSignIn, action: { label: "Contact us", href: LINKS.contactUs } },
  [JOBSEEKERS]: { signIn: LINKS.candidateSignIn, action: { label: "Browse roles", href: LINKS.browseJobs } },
};

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { signIn, action } = ACTIONS[pathname] ?? { signIn: LINKS.managerSignIn };

  const audiences = AUDIENCES.map((a) => ({ ...a, current: pathname === a.href }));
  return (
    <header className="site-header sticky top-0 z-40 bg-background">
      <div className={`${CONTAINER} flex h-16 items-center gap-2`}>
        <Link href="/" className="flex min-h-11 items-center gap-2 font-heading text-lg font-bold tracking-tight">
          <HirevineMark size={28} />
          Hirevine
        </Link>
        <nav aria-label="Main" className="ml-6 hidden gap-6 text-sm font-medium sm:flex">
          {audiences.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              aria-current={a.current ? "page" : undefined}
              className={cn("flex min-h-11 items-center hover:text-foreground", a.current ? "text-foreground" : "text-muted-foreground")}
            >
              {a.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle className="ml-auto" />
        <div className="hidden items-center gap-2 sm:flex">
          <Button asChild variant="ghost">
            <a href={signIn}>Sign in</a>
          </Button>
          {action ? (
            <Button asChild>
              <a href={action.href}>{action.label}</a>
            </Button>
          ) : null}
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="-mr-2 size-11 sm:hidden" aria-label="Menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="right">
            <SheetHeader>
              <SheetTitle>Menu</SheetTitle>
            </SheetHeader>
            <nav aria-label="Main" className="flex flex-col px-4">
              {audiences.map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  aria-current={a.current ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center border-b font-medium"
                >
                  {a.label}
                </Link>
              ))}
            </nav>
            <div className="flex flex-col gap-2 p-4">
              {action ? (
                <Button asChild className="h-11">
                  <a href={action.href} onClick={() => setOpen(false)}>{action.label}</a>
                </Button>
              ) : null}
              <Button asChild variant="outline" className="h-11">
                <a href={signIn}>Sign in</a>
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {/* The menu needs JavaScript; the links don't. */}
      <noscript>
        <nav aria-label="Main" className={`${CONTAINER} flex flex-wrap gap-x-6 border-b pb-2 text-sm font-medium sm:hidden`}>
          {[...AUDIENCES, { label: "Sign in", href: signIn }].map((a) => (
            <a key={a.href} href={a.href} className="flex min-h-11 items-center">{a.label}</a>
          ))}
        </nav>
      </noscript>
    </header>
  );
}
