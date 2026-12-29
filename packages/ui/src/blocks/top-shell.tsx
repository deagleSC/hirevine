import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import { Button } from "@hirevine/ui/components/button";
import { DropdownMenu, DropdownMenuTrigger } from "@hirevine/ui/components/dropdown-menu";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { cn } from "@hirevine/ui/lib/utils";

import { PageBody, PlainLink, TabBar, UserMenuContent, type Crumb, type LinkComponent, type NavItem, type ShellUser, type SupportLink } from "./app-shell";
import { HirevineMark } from "./hirevine-mark";
import { PageHead, type PageHeadProps } from "./page-head";
import { initials } from "./person-avatar";

export interface TopShellProps {
  /** The page's name: its main heading, and the browser tab's title. */
  title: string;
  tabTitle?: string;
  /** The page above this one, as a way back over the heading. */
  back?: Crumb;
  /** The top of the page. The heading is `title` unless this says more. Null leaves it to the page. */
  head?: Partial<Omit<PageHeadProps, "className">> | null;
  nav: NavItem[];
  /** Where the mark leads. */
  homeHref?: string;
  /** Signed in: the avatar's menu, and a tab bar on phones. */
  account?: { user: ShellUser; onSignOut: () => void; preferencesHref: string; support?: SupportLink };
  /** At the end of the top bar: notifications, or a way to sign in. */
  end?: ReactNode;
  /** A bar at the foot of the page with its main action, which stays while the page scrolls. */
  foot?: ReactNode;
  /** The page fits the screen; see `AppShell`. */
  full?: boolean | "tall";
  /** Give the whole area under the bar to the page, for a task whose panes scroll on their own. */
  fill?: boolean;
  Link?: LinkComponent;
  children: ReactNode;
}

/** The shell of an app with a few pages: they are links in the top bar, and tabs at the foot of a phone. */
export function TopShell({ title, tabTitle, back, head, nav, homeHref = "/", account, end, foot, full, fill = false, Link = PlainLink, children }: TopShellProps) {
  useTabTitle(tabTitle ?? title);
  const tabs = !!account && !foot && !fill;
  const links = nav.filter((n) => !n.phoneOnly);
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex h-14 shrink-0 items-center gap-6 border-b px-4 md:px-6">
        <Link href={homeHref} className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <HirevineMark size={28} className="rounded-md" />
          <span className="font-heading text-lg font-semibold">Hirevine</span>
        </Link>
        <nav aria-label="Main" className="flex min-w-0 items-center gap-1 max-md:hidden">
          {links.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.active ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-sm font-medium outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                n.active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {n.title}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {end}
          {account ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full max-md:hidden">
                  <Avatar className="size-8">
                    <AvatarFallback>{initials(account.user.name)}</AvatarFallback>
                  </Avatar>
                  <span className="sr-only">{account.user.name}, account</span>
                </Button>
              </DropdownMenuTrigger>
              <UserMenuContent {...account} side="bottom" Link={Link} />
            </DropdownMenu>
          ) : null}
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        {fill ? (
          <>
            <h1 className="sr-only">{title}</h1>
            {children}
          </>
        ) : (
          <PageBody label={title} full={full}>
            {head === null ? null : (
              // A page under another has its head in a band of its own, across the whole width.
              <div className={cn("flex flex-col gap-2", back && "-mx-4 -mt-4 shrink-0 border-b bg-card/60 px-4 py-4 md:-mx-6 md:-mt-6 md:px-6")}>
                {back ? <BackLink {...back} Link={Link} /> : null}
                <PageHead title={title} {...head} />
              </div>
            )}
            {children}
          </PageBody>
        )}
        {foot ? <TaskFoot>{foot}</TaskFoot> : null}
      </main>
      {tabs && account ? <TabBar nav={nav} user={account.user} onSignOut={account.onSignOut} preferencesHref={account.preferencesHref} support={account.support} Link={Link} /> : null}
    </div>
  );
}

export function BackLink({ title, href, Link = PlainLink }: Crumb & { Link?: LinkComponent }) {
  return (
    <Link href={href} className="flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <ArrowLeft className="size-4" aria-hidden /> <span className="sr-only">Back to </span>{title}
    </Link>
  );
}

/** The bar at the foot of a page or a task: a line of context, then the actions with the main one last. */
export function TaskFoot({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex shrink-0 items-center justify-between gap-x-4 gap-y-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6", className)}>{children}</div>
  );
}

/** A task with a clock, such as an assessment: only its name and what can't be out of sight, with nothing to wander off
 *  to. The mark leads back. */
export function TaskShell({ title, context, homeHref, end, Link = PlainLink, children }: {
  title: string;
  /** The role it belongs to. */
  context?: string;
  homeHref: string;
  /** At the end of the bar: the time left, and on a phone the way to finish. */
  end?: ReactNode;
  Link?: LinkComponent;
  children: ReactNode;
}) {
  useTabTitle(title);
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 md:px-6">
        <Link href={homeHref} className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <HirevineMark size={26} className="rounded-md" />
          <span className="sr-only">Back to your application</span>
        </Link>
        <h1 className="shrink-0 font-heading font-semibold">{title}</h1>
        {context ? <p className="min-w-0 truncate text-sm text-muted-foreground max-md:hidden">{context}</p> : null}
        <div className="ml-auto flex shrink-0 items-center gap-2">{end}</div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
