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
  });
}
