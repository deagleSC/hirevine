/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_MANAGER_URL?: string;
  readonly VITE_CANDIDATE_URL?: string;
  readonly VITE_ADMIN_URL?: string;
  readonly VITE_MARKETING_URL?: string;
  readonly VITE_SENTRY_DSN?: string;
}
