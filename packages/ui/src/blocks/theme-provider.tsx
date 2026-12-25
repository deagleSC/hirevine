"use client";

import { THEME_COLOR } from "@hirevine/config/theme";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { useEffect, type ComponentProps } from "react";

import { Toaster } from "@hirevine/ui/components/sonner";
import { TooltipProvider } from "@hirevine/ui/components/tooltip";
import { useCarryTheme } from "@hirevine/ui/hooks/use-carry-theme";
import { followMotion } from "@hirevine/ui/lib/motion";

/** Keeps the browser's own bars in the page's theme and the motion setting up to date, and takes the choice along to Hirevine's other sites. */
function ThemeEffects({ sites }: { sites: string[] }) {
  const { resolvedTheme } = useTheme();
  useCarryTheme(sites);
  useEffect(followMotion, []);
  useEffect(() => {
    if (!resolvedTheme) return;
    const color = resolvedTheme === "light" ? THEME_COLOR.light : THEME_COLOR.dark;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [resolvedTheme]);
  return null;
}

const NO_SITES: string[] = [];

/** Theme (dark unless this browser holds another choice), tooltips and toasts for the whole app. `sites` are the
 *  addresses of Hirevine's other apps. next-themes works in any React app, not only Next.js. */
export function UiProvider({ children, sites = NO_SITES, ...props }: ComponentProps<typeof NextThemesProvider> & { sites?: string[] }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange {...props}>
      <ThemeEffects sites={sites} />
      <TooltipProvider delayDuration={0}>
        {children}
        <Toaster />
      </TooltipProvider>
    </NextThemesProvider>
  );
}
