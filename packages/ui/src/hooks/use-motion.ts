import { useState, useSyncExternalStore } from "react";

import { motionLevel, type MotionLevel } from "@hirevine/ui/lib/motion";

function watch(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => observer.disconnect();
}

/** How much moves now: this person's choice, or their device's setting. */
export function useMotion(): MotionLevel {
  return useSyncExternalStore(watch, motionLevel, () => "full");
}

/** Whether a value has changed since it was first shown, so a change is marked and a first look isn't. */
export function useChanged(value: string) {
  const [first] = useState(value);
  return value !== first;
}
