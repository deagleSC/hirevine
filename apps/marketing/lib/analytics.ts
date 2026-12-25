/** Google Analytics, only after a visitor says yes. Until then nothing is fetched from Google and no cookie is set.
 *  Moves between pages are counted by the property's own "Page changes based on browser history events" setting. */

export type Choice = "yes" | "no";

const KEY = "hirevine-analytics";
/** Fired by "Cookie choices" in the footer, so the banner opens again. */
export const ASK_AGAIN = "hirevine:cookie-choices";

type Gtag = (...args: unknown[]) => void;
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag } & Record<`ga-disable-${string}`, boolean | undefined>;
const win = () => window as unknown as AnalyticsWindow;

export function savedChoice(): Choice | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "yes" || saved === "no" ? saved : null;
  } catch {
    return null; // storage is blocked: ask each time, and count nobody who hasn't answered
  }
}

export function saveChoice(choice: Choice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // The choice still holds until the page is closed.
  }
}

export function start(id: string) {
  const w = win();
  w[`ga-disable-${id}`] = false;
  if (w.gtag) return;
  w.dataLayer = [];
  // Google's script reads the `arguments` object itself; it ignores an array.
  w.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  // The visitor agreed to counting visits, and to nothing about advertising.
  w.gtag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
  });
  w.gtag("js", new Date());
  w.gtag("config", id, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}

/** Stops counting, and removes the cookies that Google Analytics set. */
export function stop(id: string) {
  win()[`ga-disable-${id}`] = true;
  const labels = location.hostname.split(".");
  const domains = ["", ...labels.slice(0, -1).map((_, i) => `; domain=.${labels.slice(i).join(".")}`)];
  for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]!).filter((n) => /^_ga(_|$)/.test(n))) {
    for (const domain of domains) document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }
}

/** Counts something a visitor did. It does nothing unless counting is on. */
export function count(id: string, event: string, detail: Record<string, string>) {
  const w = win();
  if (w.gtag && !w[`ga-disable-${id}`]) w.gtag("event", event, detail);
}
