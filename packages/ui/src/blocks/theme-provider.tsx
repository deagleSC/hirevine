import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

import { Toaster } from "@hirevine/ui/components/sonner";
import { TooltipProvider } from "@hirevine/ui/components/tooltip";

/** Theme (dark by default, with Light, Dark and System), tooltips and toasts for the whole app.
 *  next-themes works in any React app, not only Next.js. */
export function UiProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange {...props}>
      <TooltipProvider delayDuration={0}>
        {children}
        <Toaster />
      </TooltipProvider>
    </NextThemesProvider>
  );
}
