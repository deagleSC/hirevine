// Where each role's app lives, so a user who opens the wrong app can be sent to the right one.
import type { Role } from "./auth";

export interface AppUrls {
  manager: string;
  candidate: string;
  admin: string;
  marketing: string;
}

export function appFor(role: Role, urls: AppUrls): string {
  return urls[role];
}

export const ROLE_LABEL: Record<Role, string> = { manager: "hiring manager", candidate: "candidate", admin: "admin" };
