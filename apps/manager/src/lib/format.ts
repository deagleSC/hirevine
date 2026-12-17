/** CTC in lakhs per annum, as Indian hiring teams read it. */
export const lpa = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === "") return "–";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: 1 }) : "–";
};

export const NOTICE = (days: number | null | undefined) => {
  if (days === null || days === undefined) return "–";
  if (days === 0) return "Immediate";
  return `${days} days`;
};

export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(
    new Date(iso),
  ) + " IST";
