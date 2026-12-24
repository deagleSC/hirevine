import { useEffect } from "react";

/** Links to Hirevine's other sites take the chosen theme along as ?theme=, because each site has its own storage.
 *  Nobody who hasn't chosen gets one: they see dark everywhere. The other site reads it before it paints and takes
 *  it off the address (packages/config/theme.js). */
export function useCarryTheme(sites: string[]) {
  const key = sites.join(" ");
  useEffect(() => {
    const origins = new Set(key.split(" ").filter(Boolean).map((s) => new URL(s, location.href).origin));
    origins.delete(location.origin);
    function carry(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || !origins.has(link.origin)) return;
      let theme: string | null = null;
      try {
        theme = localStorage.getItem("theme");
      } catch {
        return;
      }
      if (!theme) return;
      const before = link.getAttribute("href")!;
      const url = new URL(link.href);
      url.searchParams.set("theme", theme);
      link.href = url.href;
      // Only this click carries it: a link copied later stays clean.
      setTimeout(() => link.setAttribute("href", before));
    }
    // A middle click opens a new tab without a click event.
    document.addEventListener("click", carry, true);
    document.addEventListener("auxclick", carry, true);
    return () => {
      document.removeEventListener("click", carry, true);
      document.removeEventListener("auxclick", carry, true);
    };
  }, [key]);
}
