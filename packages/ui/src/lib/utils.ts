import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The depth tokens (styles/globals.css) are shadows and a thing has one surface, so a later one replaces an earlier one.
const twMerge = extendTailwindMerge<"surface">({
  extend: {
    classGroups: { surface: ["panel", "well", "surface-attention", "surface-warning"] },
    theme: { shadow: ["card", "raised-sm", "raised", "raised-lg", "well", "pressed", "key"] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
