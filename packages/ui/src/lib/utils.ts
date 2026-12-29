import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// A thing has one surface (styles/globals.css), so a later one replaces an earlier one.
const twMerge = extendTailwindMerge<"surface">({
  extend: {
    classGroups: { surface: ["panel", "rows", "ai-edge"] },
    theme: { shadow: ["card"] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
