export { dateTime, shortDate } from "@hirevine/ui/lib/format";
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
