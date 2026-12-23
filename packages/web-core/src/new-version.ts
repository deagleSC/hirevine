const KEY = "hirevine:new-version-reload";
/** A second failure this soon after a reload isn't an old tab: leave the error on screen instead of looping. */
const ONCE_EVERY_MS = 60_000;

/** A release replaces the files that screens load when they're opened, so a tab from before it can't open them.
 *  Vite reports that as `vite:preloadError`: reload the page, which loads the new version at the same address. */
export function reloadOnNewVersion(win: Window = window): void {
  win.addEventListener("vite:preloadError", (event) => {
    let last: number;
    try {
      last = Number(win.sessionStorage.getItem(KEY) ?? 0);
      win.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return; // no storage, so no way to stop a loop
    }
    if (Date.now() - last < ONCE_EVERY_MS) return;
    event.preventDefault();
    win.location.reload();
  });
}
