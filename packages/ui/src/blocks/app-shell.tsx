import { ChevronsUpDown, LogOut, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import type { ComponentType, ReactNode } from "react";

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
export type LinkComponent = ComponentType<{ href: string; className?: string; children: ReactNode }>;

const PlainLink: LinkComponent = ({ href, className, children }) => (
  <a href={href} className={className}>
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
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  Link?: LinkComponent;
  /** Start collapsed to the icon rail (tablet layouts and stories). */
  defaultOpen?: boolean;
  /** Give the whole main area to the page, without padding or scrolling, for screens whose panels
   *  scroll on their own (chat beside a canvas). */
  fill?: boolean;
}

/** The app shell from shadcn's sidebar-07 block: a collapsible sidebar with the user menu (theme
 *  options and sign-out) in its footer, a fixed top bar, and a main area that scrolls on its own. */
export function AppShell({ product, nav, user, onSignOut, title, actions, children, Link = PlainLink, defaultOpen = true, fill = false }: AppShellProps) {
  return (
    <SidebarProvider defaultOpen={defaultOpen} className="h-svh">
      <Sidebar collapsible="icon">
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
          <h1 className="truncate font-heading text-base font-semibold">{title}</h1>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </header>
        {fill ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">{children}</div>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
