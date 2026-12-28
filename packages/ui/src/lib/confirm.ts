/** How someone confirms an action that is hard to undo: by holding the button, or by pressing it once for anyone who
 *  finds holding difficult. Either way a dialog or a line of text has already said what will happen. */
export type ConfirmMode = "hold" | "press";

const KEY = "confirm";
const listeners = new Set<() => void>();
let current: ConfirmMode | undefined;

export function confirmMode(): ConfirmMode {
  if (current) return current;
  try {
    return localStorage.getItem(KEY) === "press" ? "press" : "hold";
  } catch {
    return "hold";
  }
}

/** Keeps this person's choice in this browser. */
export function chooseConfirm(mode: ConfirmMode) {
  try {
    localStorage.setItem(KEY, mode);
    current = undefined;
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
    current = mode;
  }
  for (const changed of listeners) changed();
}

export function watchConfirm(changed: () => void) {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}
