import "@fontsource-variable/outfit";
import "@fontsource-variable/fira-code";
import "./styles.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { UiProvider } from "@hirevine/ui/blocks/theme-provider";
import { initErrorTracking, reloadOnNewVersion } from "@hirevine/web-core";
import { AuthProvider } from "@hirevine/web-core/react";

import { auth } from "./api";
import { APP_URLS } from "./env";
import { router } from "./router";

void initErrorTracking({ dsn: import.meta.env.VITE_SENTRY_DSN, environment: import.meta.env.MODE, app: "candidate" });
reloadOnNewVersion();

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UiProvider sites={Object.values(APP_URLS)}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={auth}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </UiProvider>
  </StrictMode>,
);
