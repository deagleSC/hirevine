// The theme before the first paint: dark, unless this browser holds another choice. One script for every app, so
// nobody sees a flash of the wrong theme while the app loads. next-themes takes over from there with the same key.
//
// Each app has its own address and so its own storage. A choice made on one is carried to the next in ?theme=
// (packages/ui/src/hooks/use-carry-theme.ts): it is kept here unless that app already has a choice, then taken off the address.

/** The page background in each theme (--background in globals.css), for the browser's own bars. */
export const THEME_COLOR = { dark: "#1A1A1A", light: "#E8EBED" };

function applyTheme(colors) {
  const root = document.documentElement;
  let theme = null;
  try {
    const url = new URL(location.href);
    const carried = url.searchParams.get("theme");
    if (carried !== null) {
      url.searchParams.delete("theme");
      history.replaceState(history.state, "", url);
      if (!localStorage.getItem("theme") && /^(light|dark|system)$/.test(carried)) localStorage.setItem("theme", carried);
    }
    theme = localStorage.getItem("theme");
  } catch {
    // Storage is blocked: dark it is.
  }
  const light = theme === "light" || (theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  const now = light ? "light" : "dark";
  root.classList.remove("light", "dark");
  root.classList.add(now);
  root.style.colorScheme = now;
  // Made here when the page has none: on the Next.js site React would add a second one if it found its own changed.
  let bars = document.querySelector('meta[name="theme-color"]');
  if (!bars) {
    bars = document.createElement("meta");
    bars.name = "theme-color";
    document.head.append(bars);
  }
  bars.content = colors[now];
}

export const THEME_SCRIPT = `(${applyTheme})(${JSON.stringify(THEME_COLOR)})`;

/** Vite plugin: puts the script in the page's head, after the tags it reads. */
export function themeBeforePaint() {
  return {
    name: "hirevine-theme",
    transformIndexHtml: () => [{ tag: "script", children: THEME_SCRIPT, injectTo: "head" }],
  };
}
