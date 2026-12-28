"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

/** Light or dark in one press, where there is no user menu: the public site, sign-in and the public job board.
 *  Signed in, User preferences has Light, Dark and System. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme = "dark", setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("size-11", className)}
      aria-label="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
  );
}
