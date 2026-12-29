import { ChevronLeft, ChevronsUpDown, CircleUserRound, LifeBuoy, LogOut, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";

import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@hirevine/ui/components/dropdown-menu";
import { Separator } from "@hirevine/ui/components/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@hirevine/ui/components/sidebar";
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { cn } from "@hirevine/ui/lib/utils";

import { HirevineMark } from "./hirevine-mark";
import { PageHead, type PageHeadProps } from "./page-head";
import { initials } from "./person-avatar";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  active?: boolean;
  /** Its name in the phone's tab bar, when the full one is too long for a tab. */
  short?: string;
  /** Shown on the tab, or beside the item in the sidebar: unread notifications, requests that wait. */
  count?: number;
  /** What the count is, for screen readers. "unread" when it isn't given. */
  countLabel?: string;
  /** The sidebar section it sits in. Items without one come first, under the app's own name. */
  group?: string;
  /** Only in the phone's tab bar, for what the top bar holds on wider screens. */
  phoneOnly?: boolean;
}

export interface ShellUser {
  name: string;
  email: string;
  subtitle?: string;
}

/** The router's link, so the shell works with TanStack Router, Next.js or a plain anchor. */
export type LinkComponent = ComponentType<{ href: string; className?: string; "aria-current"?: "page"; children: ReactNode }>;

export const PlainLink: LinkComponent = ({ children, ...props }) => (
  <a {...props}>
    {children}
  </a>
);

/** Where people write to Hirevine. The page is the app's own. */
export interface SupportLink {
  href: string;
  active?: boolean;
}

/** Who is signed in, their preferences, contacting support and sign out: from the sidebar's foot, or the phone's Account tab. */
export function UserMenuContent({ user, onSignOut, side, preferencesHref, support, Link }: { user: ShellUser; onSignOut: () => void; side: "top" | "right" | "bottom"; preferencesHref: string; support?: SupportLink; Link: LinkComponent }) {
  return (
    <DropdownMenuContent className="min-w-56" side={side} align="end" sideOffset={8}>
      <DropdownMenuLabel className="font-normal">
        <div className="grid text-sm leading-tight">
          <span className="truncate font-medium">{user.name}</span>
          <span className="truncate text-xs text-muted-foreground">{user.email}</span>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem asChild>
          <Link href={preferencesHref}>
            <SlidersHorizontal aria-hidden /> User preferences
          </Link>
        </DropdownMenuItem>
        {support ? (
          <DropdownMenuItem asChild>
            <Link href={support.href}>
              <LifeBuoy aria-hidden /> Contact support
            </Link>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onSignOut}>
        <LogOut aria-hidden /> Sign out
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

const TAB =
  "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

/** The phone's way around an app with a few destinations: they stay in reach of a thumb instead of behind a menu. */
export function TabBar({ nav, user, onSignOut, preferencesHref, support, Link }: { nav: NavItem[]; user: ShellUser; onSignOut: () => void; preferencesHref: string; support?: SupportLink; Link: LinkComponent }) {
  return (
    <nav aria-label="Main" className="flex shrink-0 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden">
      {nav.map((item) => (
        <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} className={cn(TAB, item.active && "text-foreground")}>
          {item.active ? <span aria-hidden className="marker-nav motion-tab-line absolute inset-x-6 top-0 h-1 rounded-b-full bg-primary" /> : null}
          <span className="relative">
            <item.icon className="size-5" aria-hidden />
            {item.count ? (
              <span className="absolute -top-1.5 left-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground tabular-nums">
                {item.count > 9 ? "9+" : item.count}
                <span className="sr-only"> {item.countLabel ?? "unread"}</span>
              </span>
            ) : null}
          </span>
          {item.short ?? item.title}
        </Link>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger className={TAB}>
          <CircleUserRound className="size-5" aria-hidden />
          Account
        </DropdownMenuTrigger>
        <UserMenuContent user={user} onSignOut={onSignOut} side="top" preferencesHref={preferencesHref} support={support} Link={Link} />
      </DropdownMenu>
    </nav>
  );
}

function UserMenu({ user, onSignOut, preferencesHref, Link }: { user: ShellUser; onSignOut: () => void; preferencesHref: string; Link: LinkComponent }) {
  const { isMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg">
                <AvatarFallback className="rounded-lg">{initials(user.name)}</AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.subtitle ?? user.email}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <UserMenuContent user={user} onSignOut={onSignOut} side={isMobile ? "bottom" : "right"} preferencesHref={preferencesHref} Link={Link} />
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export interface AppShellProps {
  /** Shown next to the mark, such as "Hiring" or "Admin". */
  product: string;
  nav: NavItem[];
  user: ShellUser;
  onSignOut: () => void;
  /** The app's page with `PreferencesPanel`, opened from the user menu. */
  preferencesHref?: string;
  /** Shows "Contact support": at the foot of the sidebar, and in the phone's Account tab. */
  support?: SupportLink;
  /** The one thing people come to the app to start, at the top of the sidebar: "New listing". */
  create?: { title: string; href: string; icon: LucideIcon };
  /** Under the sidebar's items: how much of the plan is used. Hidden when the sidebar folds to icons. */
  aside?: ReactNode;
  /** Puts something beside the page, such as a chat: gets the page and gives back both. */
  beside?: (page: ReactNode) => ReactNode;
  /** The page's name: in the top bar, its main heading, and the browser tab's title. */
  title: string;
  /** The tab's title when the heading alone is too general, such as "Meera Pillai: Outcome". */
  tabTitle?: string;
  /** The pages above this one, nearest last. On phones only the nearest shows, as a back link. */
  crumbs?: Crumb[];
  /** In the top bar: what works on the whole page, such as opening the assistant. */
  actions?: ReactNode;
  /** The top of the page itself. The heading is `title` unless this says more, such as a greeting. The actions move to
   *  a bar at the foot of the screen on phones, in reach of a thumb. */
  head?: Partial<Omit<PageHeadProps, "className">>;
  /** A row under the top bar that stays while the page scrolls: `PageTabs` or `QueueNav`. */
  subheader?: ReactNode;
  children: ReactNode;
  Link?: LinkComponent;
  /** Start collapsed to the icon rail (tablet layouts and stories). */
  defaultOpen?: boolean;
  /** Told when the sidebar opens or folds to icons. */
  onOpenChange?: (open: boolean) => void;
  /** The page fits the screen: something in it, such as a `TableCard`, takes the height that is left and scrolls inside.
   *  "tall" when figures and notes come first, so a short window scrolls the page instead of crushing that part. */
  full?: boolean | "tall";
  /** Give the whole main area to the page, without padding or scrolling, for screens whose panels
   *  scroll on their own (chat beside a canvas). The heading is the title in the top bar. */
  fill?: boolean;
  /** How a phone gets around: a menu button for the sidebar, a tab bar for an app with a few destinations, or
   *  nothing but the way back, for a task with its own pinned action. */
  phoneNav?: "menu" | "tabs" | "none";
}

export interface Crumb {
  title: string;
  href: string;
}

function Crumbs({ crumbs, Link }: { crumbs: Crumb[]; Link: LinkComponent }) {
  const parent = crumbs.at(-1);
  if (!parent) return null;
  const link = "text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-sm";
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 shrink items-center">
      <Link href={parent.href} className={cn(link, "-ml-2 flex size-11 shrink-0 items-center justify-center md:-ml-1 md:size-9 lg:hidden")}>
        <ChevronLeft className="size-5" aria-hidden />
        <span className="sr-only">Back to {parent.title}</span>
      </Link>
      <ol className="hidden min-w-0 items-center gap-2 lg:flex">
        {crumbs.map((c) => (
          <Fragment key={c.href}>
            <li className="min-w-0">
              <Link href={c.href} className={cn(link, "block max-w-56 truncate")}>{c.title}</Link>
            </li>
            <li aria-hidden className="text-muted-foreground/60">/</li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

/** The sidebar's sections, in the order their first items come. */
function navGroups(nav: NavItem[], product: string) {
  const groups = new Map<string, NavItem[]>([[product, []]]);
  for (const item of nav) {
    if (item.phoneOnly) continue;
    const name = item.group ?? product;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].filter(([, items]) => items.length);
}

/** A page's main action, at the foot of a phone's screen. */
export function PinnedActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex shrink-0 flex-wrap items-center gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:grow", className)}>{children}</div>;
}

/** The part of a shell the page scrolls in. */
export function PageBody({ label, full = false, className, children }: { label: string; full?: boolean | "tall"; className?: string; children: ReactNode }) {
  return (
    // Focusable, so a page of plain text can be scrolled from the keyboard.
    <div tabIndex={0} role="group" aria-label={label} className="motion-page flex min-h-0 flex-1 flex-col overflow-y-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
      <div className={cn("flex flex-col gap-5 p-4 md:p-6", full && "min-h-[32rem] flex-1 gap-4", full === "tall" && "min-h-[46rem]", !full && "pb-10", className)}>{children}</div>
    </div>
  );
}

/** The app shell from shadcn's sidebar-07 block: a collapsible sidebar (folded to icons on a tablet) with the user menu (preferences
 *  and sign-out) in its footer, a fixed top bar, and a main area that scrolls on its own. */
export function AppShell({ product, nav, user, onSignOut, preferencesHref = "/preferences", support, title, tabTitle, crumbs = [], actions, subheader, children, Link = PlainLink, defaultOpen = true, onOpenChange, head, create, aside, beside = (page) => page, full = false, fill = false, phoneNav = "menu" }: AppShellProps) {
  useTabTitle(tabTitle ?? title);
  const [open, setOpen] = useState(() => defaultOpen && window.innerWidth >= 1024);
  const pinned = useIsMobile() && !fill && !!head?.actions;
  const hideMenu = phoneNav === "menu" ? "" : "max-md:hidden";
  return (
    <SidebarProvider open={open} onOpenChange={(o) => { setOpen(o); onOpenChange?.(o); }} className="h-svh">
      <Sidebar collapsible="icon" role="navigation" aria-label="Main">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link href="/">
                  {/* Wrapped so the menu button's [&>svg]:size-4 rule doesn't shrink the mark. */}
                  <span className="flex size-8 shrink-0 items-center justify-center">
                    <HirevineMark size={32} className="rounded-lg" />
                  </span>
                  <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:sr-only">
                    <span className="truncate font-heading font-semibold">Hirevine</span>
                    <span data-testid="workspace-name" className="truncate text-xs text-muted-foreground">{product}</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {create ? (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip={create.title} className="justify-center border bg-background shadow-xs dark:bg-input/30">
                  <Link href={create.href}>
                    <create.icon aria-hidden />
                    <span className="font-medium">{create.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          {navGroups(nav, product).map(([group, items]) => (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarMenu>
                {items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={item.active} tooltip={item.title}>
                      <Link href={item.href}>
                        <item.icon aria-hidden />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                    {item.count ? (
                      <SidebarMenuBadge>
                        {item.count > 99 ? "99+" : item.count}
                        <span className="sr-only"> {item.countLabel ?? "unread"}</span>
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
          {aside ? <div className="px-2 group-data-[collapsible=icon]:hidden">{aside}</div> : null}
        </SidebarContent>
        <SidebarFooter>
          {support ? (
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={support.active} tooltip="Contact support">
                  <Link href={support.href}>
                    <LifeBuoy aria-hidden />
                    <span>Contact support</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          ) : null}
          <UserMenu user={user} onSignOut={onSignOut} preferencesHref={preferencesHref} Link={Link} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-h-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className={cn("-ml-1", hideMenu)} />
          <Separator orientation="vertical" className={cn("mr-2 data-[orientation=vertical]:h-4", hideMenu)} />
          <Crumbs crumbs={crumbs} Link={Link} />
          {fill ? <h1 className="min-w-0 truncate type-bar">{title}</h1> : <p className="min-w-0 truncate type-bar" aria-hidden>{title}</p>}
          <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">{actions}</div>
        </header>
        {subheader}
        {beside(
          fill ? (
            <div className="motion-page flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
          ) : (
            <PageBody label={title} full={full}>
              <PageHead title={title} {...head} actions={pinned ? null : head?.actions} />
              {children}
            </PageBody>
          ),
        )}
        {pinned ? <PinnedActions>{head?.actions}</PinnedActions> : null}
        {phoneNav === "tabs" ? <TabBar nav={nav} user={user} onSignOut={onSignOut} preferencesHref={preferencesHref} support={support} Link={Link} /> : null}
      </SidebarInset>
    </SidebarProvider>
  );
}
