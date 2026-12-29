// Dates and numbers, written one way everywhere. Hirevine runs on Indian time, so exact times name it.
const ZONE = "Asia/Kolkata";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: ZONE, ...o });

const DAY = fmt({ day: "numeric", month: "short" });
const DAY_YEAR = fmt({ day: "numeric", month: "short", year: "numeric" });
const TIME = fmt({ hour: "numeric", minute: "2-digit" });
const YEAR = fmt({ year: "numeric" });

type When = string | number | Date;

/** "23 Dec", with the year once it isn't this one. */
export function shortDate(at: When, now: When = Date.now()) {
  const d = new Date(at);
  return (YEAR.format(d) === YEAR.format(new Date(now)) ? DAY : DAY_YEAR).format(d);
}

/** "23 Dec 2026", for public dates that are read long after. */
export const fullDate = (at: When) => DAY_YEAR.format(new Date(at));

/** "7:21 pm". */
export const clockTime = (at: When) => TIME.format(new Date(at));

/** "23 Dec, 7:21 pm IST", for deadlines and records. */
export const dateTime = (at: When, now?: When) => `${shortDate(at, now)}, ${clockTime(at)} IST`;

/** "5 min ago" or "2 days ago" within a week, then the date. Pair it with the exact time (see `TimeAgo`). */
export function ago(at: When, now: When = Date.now()) {
  const mins = Math.round((new Date(now).getTime() - new Date(at).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "yesterday" : `${days} days ago`;
  return shortDate(at, now);
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "3 days left", "5 hours left" or "20 minutes left" until a deadline, rounded down so it never promises more
 *  than there is. "Time's up" once it has passed. */
export function timeLeft(deadline: When, now: When = Date.now()) {
  const mins = Math.floor((new Date(deadline).getTime() - new Date(now).getTime()) / 60_000);
  if (mins < 0) return "Time limit reached";
  if (mins >= 48 * 60) return `${plural(Math.floor(mins / 1440), "day")} left`;
  if (mins >= 60) return `${plural(Math.floor(mins / 60), "hour")} left`;
  return `${plural(Math.max(1, mins), "minute")} left`;
}

/** "30 minutes" or "4 hours": how long something takes. */
export const duration = (minutes: number) =>
  minutes >= 60 && minutes % 60 === 0 ? plural(minutes / 60, "hour") : plural(minutes, "minute");

/** Rupees as Indian teams read them: ₹1,234.50. */
export const inr = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A share as a whole percentage: "84%". */
export const pct = (share: number | null | undefined) => (share == null ? "–" : `${Math.round(share * 100)}%`);
