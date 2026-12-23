import { useCallback, useEffect, useRef, useState } from "react";

/** iPhones can't put a page in full screen, so there it isn't asked for. */
export const fullscreenSupported = () => typeof document !== "undefined" && !!document.fullscreenEnabled;

export function useFullscreen() {
  const [on, setOn] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const change = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  // The whole document, so dialogs and menus still show. Needs a click or key press behind it.
  const enter = useCallback(() => document.documentElement.requestFullscreen().catch(() => undefined), []);
  const exit = useCallback(async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
  }, []);
  return { on, supported: fullscreenSupported(), enter, exit };
}

export type CameraState = "idle" | "asking" | "on" | "off" | "blocked" | "missing";

/** The candidate's own camera, for them to see themselves. It never leaves the page: nothing is sent or recorded. */
export function useCamera() {
  const [state, setState] = useState<CameraState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const current = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const stop = useCallback(() => {
    current.current?.getTracks().forEach((t) => t.stop());
    current.current = null;
    setStream(null);
    setState((s) => (s === "on" ? "off" : s));
  }, []);
  const start = useCallback(async () => {
    setState("asking");
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } });
      if (!mounted.current) return next.getTracks().forEach((t) => t.stop());
      current.current?.getTracks().forEach((t) => t.stop());
      current.current = next;
      setStream(next);
      setState("on");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setState(name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "blocked");
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      current.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return { state, stream, start, stop };
}

export type LeftKind = "tab_hidden" | "window_blur" | "fullscreen_exit";

/** Notices the candidate leaving the interview while `armed`: another tab, a minimised window, another app in
 *  front, or out of full screen. A reload or closing the page isn't reported; coming back is counted as a rejoin. */
export function useLeaving(armed: boolean, onLeave: (kind: LeftKind) => void) {
  const report = useRef(onLeave);
  report.current = onLeave;
  useEffect(() => {
    if (!armed) return;
    let unloading = false;
    let blurred: ReturnType<typeof setTimeout> | undefined;
    let full = !!document.fullscreenElement;
    const unload = () => {
      unloading = true;
      setTimeout(() => (unloading = false), 2000);
    };
    const visibility = () => {
      if (document.visibilityState === "hidden" && !unloading) report.current("tab_hidden");
    };
    const blur = () => {
      clearTimeout(blurred);
      // A passing notification takes the focus for a moment; that isn't leaving.
      blurred = setTimeout(() => {
        if (!document.hasFocus() && document.visibilityState === "visible" && !unloading) report.current("window_blur");
      }, 1500);
    };
    const fullscreen = () => {
      const was = full;
      full = !!document.fullscreenElement;
      if (was && !full && !unloading) report.current("fullscreen_exit");
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("pagehide", unload);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", blur);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      clearTimeout(blurred);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("pagehide", unload);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", blur);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  }, [armed]);
}
