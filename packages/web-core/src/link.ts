/** The secret in a one-time link (an invite, a password reset). It sits after the #, which browsers never send to a
 *  server, so it stays out of logs. */
export const linkCode = (): string => window.location.hash.replace(/^#/, "");

/** An address without what follows the #, for error reports. */
export const withoutCode = (url: string): string => url.split("#", 1)[0]!;
