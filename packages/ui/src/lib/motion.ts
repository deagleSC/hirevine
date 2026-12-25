/** How much moves: everything, only fades, or nothing. The settings are in styles/motion.css. */
export const MOTION_LEVELS = ["full", "reduced", "off"] as const;
export type MotionLevel = (typeof MOTION_LEVELS)[number];

// packages/config/theme.js reads the same key before the first paint.
const KEY = "motion";
const REDUCE = "(prefers-reduced-motion: reduce)";

const isLevel = (value: unknown): value is MotionLevel => MOTION_LEVELS.includes(value as MotionLevel);

function chosen(): MotionLevel | null {
  try {
    const value = localStorage.getItem(KEY);
    return isLevel(value) ? value : null;
  } catch {
    return null;
  }
}

function apply(level: MotionLevel) {
  document.documentElement.dataset.motion = level;
}

const fromDevice = (): MotionLevel => (window.matchMedia(REDUCE).matches ? "reduced" : "full");

/** What the page shows now. */
export function motionLevel(): MotionLevel {
  const value = document.documentElement.dataset.motion;
  return isLevel(value) ? value : fromDevice();
}

/** Keeps this person's choice in this browser. */
export function chooseMotion(level: MotionLevel) {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
  apply(level);
}

// Capturing, so what the click opens already moves.
const FIRST_USE = ["pointerdown", "keydown"] as const;

function used() {
  delete document.documentElement.dataset.motionStart;
  for (const event of FIRST_USE) document.removeEventListener(event, used, true);
}

/** Follows the choice made in another tab, and the device's setting for anyone who hasn't chosen. Pages start to
 *  move once someone has clicked or pressed a key: the first one is simply there. */
export function followMotion() {
  const update = () => apply(chosen() ?? fromDevice());
  const onStorage = (e: StorageEvent) => e.key === KEY && update();
  const device = window.matchMedia(REDUCE);
  update();
  for (const event of FIRST_USE) document.addEventListener(event, used, true);
  device.addEventListener("change", update);
  window.addEventListener("storage", onStorage);
  return () => {
    for (const event of FIRST_USE) document.removeEventListener(event, used, true);
    device.removeEventListener("change", update);
    window.removeEventListener("storage", onStorage);
  };
}

/** A duration from styles/motion.css, in milliseconds, for movement a script draws. Zero unless everything may move. */
export function motionDuration(name: "base" | "slow" | "stage") {
  if (motionLevel() !== "full") return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--motion-${name}`).trim();
  return parseFloat(value) * (value.endsWith("ms") ? 1 : 1000) || 0;
}
