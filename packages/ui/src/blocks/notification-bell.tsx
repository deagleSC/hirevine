import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@hirevine/ui/components/popover";
import { cn } from "@hirevine/ui/lib/utils";

import { TimeAgo } from "./time-ago";

export interface BellNotification {
  id: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
  /** The last event a rolled-up notification counted. */
  updated_at?: string;
  /** How many events it counts (more than 1 for a roll-up such as "14 new applications"). */
  count?: number;
}

export type NotificationLink = ComponentType<{ href: string; className?: string; children: ReactNode; onClick?: () => void }>;

const PlainLink: NotificationLink = ({ href, className, children, onClick }) => (
  <a href={href} className={className} onClick={onClick}>
    {children}
  </a>
);

/** One notification as a whole-row link. Opening it marks it read (through `onOpen`). */
export function NotificationItem({ n, Link = PlainLink, onOpen, now, className }: {
  n: BellNotification;
  Link?: NotificationLink;
  onOpen?: (n: BellNotification) => void;
  now?: number;
  className?: string;
}) {
  return (
    <Link
      href={n.link}
      onClick={() => onOpen?.(n)}
      className={cn(
        "flex gap-3 px-4 py-3 outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
        n.read && "text-muted-foreground",
        className,
      )}
    >
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "shadow-well" : "bg-primary")} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-sm", n.read ? "font-normal" : "font-semibold")}>
          {n.title}
          {!n.read ? <span className="sr-only"> (unread)</span> : null}
        </span>
        {n.body ? <span className="line-clamp-2 text-sm text-muted-foreground">{n.body}</span> : null}
        <TimeAgo at={n.updated_at ?? n.created_at} now={now} className="text-xs text-muted-foreground" />
      </span>
      {n.count && n.count > 1 ? (
        <Badge variant="secondary" className="shrink-0 self-start tabular-nums" aria-label={`${n.count} updates`}>
          {n.count}
        </Badge>
      ) : null}
    </Link>
  );
}

/** How many notifications the bell's overlay shows; the rest are on the notifications page. */
export const BELL_PREVIEW = 2;

/** The in-app notification centre: a bell with the unread count in the top bar, opening the latest two
 *  notifications and a link to all of them. Opening a notification marks it read. */
export function NotificationBell({ items, unread, onMarkAllRead, onOpen, onOpenChange, Link = PlainLink, live = true, now, allHref = "/notifications" }: {
  items: BellNotification[];
  unread: number;
  onMarkAllRead: () => void;
  /** Called when a notification is opened, to mark it read. */
  onOpen?: (n: BellNotification) => void;
  onOpenChange?: (open: boolean) => void;
  Link?: NotificationLink;
  /** False while the live stream is down and the list is refreshed by polling. */
  live?: boolean;
  now?: number;
  /** The notifications page. */
  allHref?: string;
}) {
  const count = unread > 9 ? "9+" : `${unread}`;
  // The name holds the number as shown, so saying what you see works with voice control.
  const label = unread ? `Notifications, ${count} unread` : "Notifications";
  const shown = items.slice(0, BELL_PREVIEW);
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="relative" data-testid="notification-bell">
          <Bell aria-hidden />
          {unread ? (
            <span aria-hidden className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground tabular-nums">
              {count}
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
            <CheckCheck aria-hidden /> Mark all as read
          </Button>
        </div>
        {shown.length ? (
          <ul className="flex flex-col">
            {shown.map((n) => (
              <li key={n.id} className="border-b">
                <PopoverClose asChild>
                  <div>
                    <NotificationItem n={n} Link={Link} onOpen={onOpen} now={now} />
                  </div>
                </PopoverClose>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-b px-4 py-6 text-sm text-muted-foreground">No notifications. New applications, results and invitations appear here.</p>
        )}
        <PopoverClose asChild>
          <div>
            <Link href={allHref} className="flex items-center justify-center gap-1 px-4 py-2.5 text-sm font-medium text-link hover:bg-accent">
              View all notifications <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
