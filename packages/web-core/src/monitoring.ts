import { withoutCode } from "./link";

let capture: ((error: unknown) => void) | undefined;

/** A crash that a screen caught, which Sentry doesn't see by itself. */
export const reportCrash = (error: unknown): void => capture?.(error);

// Error tracking in the browser. Sentry is loaded only when a DSN is configured, so it costs nothing
// in bundles for local development.
export async function initErrorTracking(options: { dsn?: string; environment?: string; app: string }): Promise<void> {
  if (!options.dsn) return;
  const Sentry = await import("@sentry/react");
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    initialScope: { tags: { app: options.app } },
    tracesSampleRate: 0,
    // One-time links keep their secret after the #, so it is cut from every address that is sent.
    beforeSend: (event) => {
      if (event.request?.url) event.request.url = withoutCode(event.request.url);
      return event;
    },
    beforeBreadcrumb: (crumb) => {
      for (const key of ["from", "to", "url"]) {
        const value: unknown = crumb.data?.[key];
        if (crumb.data && typeof value === "string") crumb.data[key] = withoutCode(value);
      }
      return crumb;
    },
  });
  capture = Sentry.captureException;
}
