import type { Schemas } from "@hirevine/api-client";

export type Vendor = Schemas["AdminVendor"];
export type Figure = Schemas["AdminVendorFigure"];

const URGENCY: Record<Figure["level"], number> = { over: 3, warning: 2, ok: 1, unknown: 0 };
const share = (f: Figure) => (f.value !== null && f.limit && !f.old ? f.value / f.limit : -1);

/** The figure that says most about an integration: the one closest to its limit, or else the first with a value. */
export function headline(vendor: Vendor): Figure | undefined {
  const [closest] = [...vendor.figures].sort((a, b) => URGENCY[b.level] - URGENCY[a.level] || share(b) - share(a));
  return closest && share(closest) >= 0 ? closest : (vendor.figures.find((f) => f.value !== null) ?? closest);
}

export const nearLimit = (v: Vendor) => v.figures.some((f) => f.level === "warning" || f.level === "over");
export const inTrouble = (v: Vendor) => v.health === "degraded" || v.health === "down" || nearLimit(v);

const amount = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: n < 100 ? 2 : 0 });

/** "437 MB of 500 MB", with units that go before or against the number where people expect them. */
export function used({ value, limit, unit }: Figure): string {
  const f = (n: number) => (unit === "USD" ? `$${amount(n)}` : unit === "INR" ? `₹${amount(n)}` : unit === "%" ? `${amount(n)}%` : amount(n));
  const after = ["USD", "INR", "%"].includes(unit) ? "" : ` ${unit}`;
  if (value === null) return limit === null ? "No data" : `No data, limit ${f(limit)}${after}`;
  return `${f(value)}${limit === null ? "" : ` of ${f(limit)}`}${after}`;
}

/** The categories in the order the server lists them, each with its integrations. */
export function byCategory(vendors: Vendor[]): [string, Vendor[]][] {
  const groups = new Map<string, Vendor[]>();
  for (const v of vendors) groups.set(v.category, [...(groups.get(v.category) ?? []), v]);
  return [...groups];
}
