import { ChevronLeft, ChevronsUpDown, LogOut, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Fragment, type ComponentType, type ReactNode } from "react";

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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@hirevine/ui/components/sidebar";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { cn } from "@hirevine/ui/lib/utils";

import { HirevineMark } from "./hirevine-mark";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  active?: boolean;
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

function UserMenu({ user, onSignOut }: { user: ShellUser; onSignOut: () => void }) {
  const { isMobile } = useSidebar();
  const { theme, setTheme } = useTheme();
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
          <DropdownMenuContent className="min-w-56 rounded-lg" side={isMobile ? "bottom" : "right"} align="end" sideOffset={4}>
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
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={onSignOut}>
                <LogOut aria-hidden /> Sign out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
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
  /** Give the whole main area to the page, without padding or scrolling, for screens whose panels
   *  scroll on their own (chat beside a canvas). */
  fill?: boolean;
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
      <Link href={parent.href} className={cn(link, "-ml-1 flex size-9 shrink-0 items-center justify-center lg:hidden")}>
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

/** The app shell from shadcn's sidebar-07 block: a collapsible sidebar with the user menu (theme
 *  options and sign-out) in its footer, a fixed top bar, and a main area that scrolls on its own. */
export function AppShell({ product, nav, user, onSignOut, title, tabTitle, crumbs = [], actions, subheader, children, Link = PlainLink, defaultOpen = true, fill = false }: AppShellProps) {
  useTabTitle(tabTitle ?? title);
  return (
    <SidebarProvider defaultOpen={defaultOpen} className="h-svh">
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
          <SidebarGroup>
            <SidebarGroupLabel>{product}</SidebarGroupLabel>
            <SidebarMenu>
              {nav.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton asChild isActive={item.active} tooltip={item.title}>
                    <Link href={item.href}>
                      <item.icon aria-hidden />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <UserMenu user={user} onSignOut={onSignOut} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-h-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <Crumbs crumbs={crumbs} Link={Link} />
          <h1 className="min-w-0 truncate type-page">{title}</h1>
          <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">{actions}</div>
        </header>
        {subheader}
        {fill ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">{children}</div>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
