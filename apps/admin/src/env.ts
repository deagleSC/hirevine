import type { AppUrls } from "@hirevine/web-core";

export const API_URL = import.meta.env.VITE_API_URL ?? "";

export const APP_URLS: AppUrls = {
  manager: import.meta.env.VITE_MANAGER_URL ?? "http://localhost:5173",
  candidate: import.meta.env.VITE_CANDIDATE_URL ?? "http://localhost:5174",
  admin: import.meta.env.VITE_ADMIN_URL ?? "http://localhost:5175",
  marketing: import.meta.env.VITE_MARKETING_URL ?? "http://localhost:3002",
};
