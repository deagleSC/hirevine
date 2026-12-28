import { ChevronLeft, ChevronsUpDown, CircleUserRound, LifeBuoy, LogOut, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";

import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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
import { useMotion } from "@hirevine/ui/hooks/use-motion";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { chooseMotion, type MotionLevel } from "@hirevine/ui/lib/motion";
import { cn } from "@hirevine/ui/lib/utils";

import { HirevineMark } from "./hirevine-mark";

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

const PlainLink: LinkComponent = ({ children, ...props }) => (
  <a {...props}>
    {children}
  </a>
);

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Where people write to Hirevine. The page is the app's own. */
export interface SupportLink {
  href: string;
  active?: boolean;
}

/** Who is signed in, the theme, how much moves, contacting support and sign out: from the sidebar's foot, or the phone's Account tab. */
function UserMenuContent({ user, onSignOut, side, support, Link = PlainLink }: { user: ShellUser; onSignOut: () => void; side: "top" | "right" | "bottom"; support?: SupportLink; Link?: LinkComponent }) {
  const { theme, setTheme } = useTheme();
  const motion = useMotion();
  return (
    <DropdownMenuContent className="min-w-56 rounded-lg" side={side} align="end" sideOffset={4}>
      <DropdownMenuLabel className="font-normal">
        <div className="grid text-sm leading-tight">
          <span className="truncate font-medium">{user.name}</span>
          <span className="truncate text-xs text-muted-foreground">{user.email}</span>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme ?? "dark"} onValueChange={setTheme}>
        <DropdownMenuRadioItem value="light">
          <Sun aria-hidden /> Light
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark">
          <Moon aria-hidden /> Dark
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="system">
          <Monitor aria-hidden /> System
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">Motion</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={motion} onValueChange={(level) => chooseMotion(level as MotionLevel)}>
        <DropdownMenuRadioItem value="full">Full</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="reduced">Reduced</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="off">Off</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {support ? (
          <DropdownMenuItem asChild>
            <Link href={support.href}>
              <LifeBuoy aria-hidden /> Contact support
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  );
}

const TAB =
  "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

/** The phone's way around an app with a few destinations: they stay in reach of a thumb instead of behind a menu. */
function TabBar({ nav, user, onSignOut, support, Link }: { nav: NavItem[]; user: ShellUser; onSignOut: () => void; support?: SupportLink; Link: LinkComponent }) {
  return (
    <nav aria-label="Main" className="flex shrink-0 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden">
      {nav.map((item) => (
        <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} className={cn(TAB, item.active && "text-foreground")}>
          {item.active ? <span aria-hidden className="motion-tab-line absolute inset-x-6 top-0 h-0.5 rounded-full bg-primary" /> : null}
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
        <UserMenuContent user={user} onSignOut={onSignOut} side="top" support={support} Link={Link} />
      </DropdownMenu>
    </nav>
  );
}

function UserMenu({ user, onSignOut }: { user: ShellUser; onSignOut: () => void }) {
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
          <UserMenuContent user={user} onSignOut={onSignOut} side={isMobile ? "bottom" : "right"} />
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
  /** Shows "Contact support": at the foot of the sidebar, and in the phone's Account tab. */
  support?: SupportLink;
  /** The page's name: its only main heading, and the browser tab's title. */
  title: string;
  /** The tab's title when the heading alone is too general, such as "Meera Pillai: Outcome". */
  tabTitle?: string;
  /** The pages above this one, nearest last. On phones only the nearest shows, as a back link. */
  crumbs?: Crumb[];
  actions?: ReactNode;
  /** A row under the top bar that stays while the page scrolls: `PageTabs` or `QueueNav`. */
  subheader?: ReactNode;
  children: ReactNode;
  Link?: LinkComponent;
  /** Start collapsed to the icon rail (tablet layouts and stories). */
  defaultOpen?: boolean;
  /** Told when the sidebar opens or folds to icons. */
  onOpenChange?: (open: boolean) => void;
  /** Give the whole main area to the page, without padding or scrolling, for screens whose panels
   *  scroll on their own (chat beside a canvas). */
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

/** The app shell from shadcn's sidebar-07 block: a collapsible sidebar with the user menu (theme
 *  options and sign-out) in its footer, a fixed top bar, and a main area that scrolls on its own. */
export function AppShell({ product, nav, user, onSignOut, support, title, tabTitle, crumbs = [], actions, subheader, children, Link = PlainLink, defaultOpen = true, onOpenChange, fill = false, phoneNav = "menu" }: AppShellProps) {
  useTabTitle(tabTitle ?? title);
  const [open, setOpen] = useState(defaultOpen);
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
                    <span className="truncate text-xs text-muted-foreground">{product}</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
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
          <UserMenu user={user} onSignOut={onSignOut} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-h-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className={cn("-ml-1", hideMenu)} />
          <Separator orientation="vertical" className={cn("mr-2 data-[orientation=vertical]:h-4", hideMenu)} />
          <Crumbs crumbs={crumbs} Link={Link} />
          <h1 className="min-w-0 truncate type-page">{title}</h1>
          <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">{actions}</div>
        </header>
        {subheader}
        {fill ? (
          <div className="motion-page flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
        ) : (
          // Focusable, so a page of plain text can be scrolled from the keyboard.
          <div tabIndex={0} role="group" aria-label={title} className="motion-page min-h-0 flex-1 overflow-y-auto p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset md:p-8">
            {children}
          </div>
        )}
        {phoneNav === "tabs" ? <TabBar nav={nav} user={user} onSignOut={onSignOut} support={support} Link={Link} /> : null}
      </SidebarInset>
    </SidebarProvider>
  );
}
