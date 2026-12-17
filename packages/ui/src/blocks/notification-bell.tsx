import { Bell, CheckCheck } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@hirevine/ui/components/popover";
import { ScrollArea } from "@hirevine/ui/components/scroll-area";
import { cn } from "@hirevine/ui/lib/utils";

export interface BellNotification {
  id: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
}

type LinkLike = ComponentType<{ href: string; className?: string; children: ReactNode; onClick?: () => void }>;

const PlainLink: LinkLike = ({ href, className, children, onClick }) => (
  <a href={href} className={className} onClick={onClick}>
    {children}
  </a>
);

function ago(iso: string, now = Date.now()) {
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(iso));
}

/** The in-app notification centre: a bell with the unread count in the top bar, opening a list of the
 *  latest notifications. Opening it doesn't mark them read; "Mark all read" does. */
export function NotificationBell({ items, unread, onMarkAllRead, onOpenChange, Link = PlainLink, live = true, now }: {
  items: BellNotification[];
  unread: number;
  onMarkAllRead: () => void;
  onOpenChange?: (open: boolean) => void;
  Link?: LinkLike;
  /** False while the live stream is down and the list is refreshed by polling. */
  live?: boolean;
  now?: number;
}) {
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="relative" data-testid="notification-bell">
          <Bell aria-hidden />
          {unread ? (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" aria-labelledby="notifications-heading">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <p id="notifications-heading" className="font-heading text-sm font-semibold">Notifications</p>
            {!live ? <p className="text-xs text-muted-foreground">Updates every 30 seconds</p> : null}
          </div>
          <Button variant="ghost" size="sm" onClick={onMarkAllRead} disabled={!unread}>
            <CheckCheck aria-hidden /> Mark all read
          </Button>
        </div>
        {items.length ? (
          <ScrollArea className="max-h-96">
            <ul className="flex flex-col">
              {items.map((n) => (
                <li key={n.id} className="border-b last:border-b-0">
                  <Link href={n.link} className={cn("flex gap-3 px-4 py-3 hover:bg-accent", !n.read && "bg-primary/5")}>
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} aria-hidden />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-medium">
                        {n.title}
                        {!n.read ? <span className="sr-only"> (unread)</span> : null}
                      </span>
                      {n.body ? <span className="text-sm text-muted-foreground">{n.body}</span> : null}
                      <span className="text-xs text-muted-foreground">{ago(n.created_at, now)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </ScrollArea>
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">Nothing yet. New applications, results and invites show up here.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
