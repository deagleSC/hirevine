import { ago, dateTime } from "@hirevine/ui/lib/format";

/** How long ago something happened, with the exact time on hover and for screen readers' `time` element. */
export function TimeAgo({ at, now, className }: { at: string; now?: number; className?: string }) {
  return (
    <time dateTime={at} title={dateTime(at)} className={className}>
      {ago(at, now)}
    </time>
  );
}
