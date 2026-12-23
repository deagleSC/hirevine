// Where to go after sign-in: the page someone asked for while signed out, carried in `?redirect=`.
export type AuthSearch = { redirect?: string };

/** Only same-app paths are followed after sign-in, so a crafted link can't send people elsewhere. */
export function safeRedirect(r: string | undefined): string {
  return r && /^\/(?![/\\])/.test(r) ? r : "/";
}

export const validateAuthSearch = (s: Record<string, unknown>): AuthSearch =>
  typeof s.redirect === "string" ? { redirect: s.redirect } : {};
