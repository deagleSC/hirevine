const KEY = "hirevine:new-version-reload";
/** A second failure this soon after a reload isn't an old tab: leave the error on screen instead of looping. */
const ONCE_EVERY_MS = 60_000;
/** The app's first script. Its name holds a hash of its content, so each release has another one. */
const ENTRY = 'script[type="module"][src]';

/** A release replaces the files that screens load when they're opened, so a tab from before it can't open them.
 *  Vite reports that as `vite:preloadError`: reload the page, which loads the new version at the same address. */
export function reloadOnNewVersion(win: Window = window): void {
  win.addEventListener("vite:preloadError", (event) => {
    if (!mayReload(win)) return;
    event.preventDefault();
    win.location.reload();
  });
}

/** After a screen crashed. A tab from before a release can also break on an answer whose shape the release changed, and
 *  only a reload fixes that. Resolves to true when a newer version is live and the page is reloading. */
export async function reloadIfOutdated(win: Window = window, load: typeof fetch = (...args) => fetch(...args)): Promise<boolean> {
  const running = win.document.querySelector<HTMLScriptElement>(ENTRY)?.getAttribute("src");
  if (!running) return false;
  try {
    const res = await load("/", { cache: "no-store" });
    if (!res.ok) return false;
    const live = new DOMParser().parseFromString(await res.text(), "text/html").querySelector(ENTRY)?.getAttribute("src");
    if (!live || live === running || !mayReload(win)) return false;
  } catch {
    return false; // offline: we can't tell, so the crash stays on screen
  }
  win.location.reload();
  return true;
}

/** Records this reload, unless one just happened. */
function mayReload(win: Window): boolean {
  try {
    const last = Number(win.sessionStorage.getItem(KEY) ?? 0);
    win.sessionStorage.setItem(KEY, String(Date.now()));
    return Date.now() - last >= ONCE_EVERY_MS;
  } catch {
    return false; // no storage, so no way to stop a loop
  }
}
