import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The depth tokens (styles/globals.css) are shadows, so a later one replaces an earlier one.
const twMerge = extendTailwindMerge({
  extend: { theme: { shadow: ["card", "raised-sm", "raised", "raised-lg", "well", "pressed", "key"] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
