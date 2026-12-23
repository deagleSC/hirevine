import { useCallback, useEffect, useRef, useState } from "react";

/** What the device check found; sent with Start for the hiring team's context (never scored). */
export type DeviceReport = {
  mic: "ok" | "quiet" | "blocked" | "missing" | "skipped";
  speaker: "ok" | "not_heard" | "skipped";
  camera: "ok" | "blocked" | "missing" | "skipped";
  fullscreen: boolean;
  network_ms: number | null;
  browser: string;
  voice_ok: boolean;
};

/** Voice needs WebRTC, microphone capture and Web Audio. */
export function browserSupportsVoice(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.RTCPeerConnection === "function" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.AudioContext === "function"
  );
}

/** A short, human browser name for the report ("Chrome 131 on Android"), from the user agent. */
export function browserName(ua = navigator.userAgent): string {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  const m =
    ua.match(/Edg\/(\d+)/) ? ["Edge", ua.match(/Edg\/(\d+)/)![1]] :
    ua.match(/Firefox\/(\d+)/) ? ["Firefox", ua.match(/Firefox\/(\d+)/)![1]] :
    ua.match(/Chrome\/(\d+)/) ? ["Chrome", ua.match(/Chrome\/(\d+)/)![1]] :
    ua.match(/Version\/(\d+).*Safari/) ? ["Safari", ua.match(/Version\/(\d+).*Safari/)![1]] : ["Browser", ""];
  return `${m[0]}${m[1] ? ` ${m[1]}` : ""}${os ? ` on ${os}` : ""}`.slice(0, 120);
}

export type MicState = "idle" | "asking" | "listening" | "blocked" | "missing";

/** Asks for the microphone and reports its input level (0 to 1) while listening. `heard` turns true once
 *  the level has gone past speaking volume, which is what "ok" means in the report. */
export function useMicLevel() {
  const [state, setState] = useState<MicState>("idle");
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const stop = useRef<() => void>(() => {});

  const start = useCallback(async () => {
    stop.current();
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setState(name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "blocked");
      return;
    }
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let frame = 0;
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      const l = Math.min(1, rms * 8); // speech at a normal distance reads around 0.3 to 0.8
      setLevel(l);
      if (l > 0.15) setHeard(true);
      frame = requestAnimationFrame(tick);
    };
    tick();
    setState("listening");
    stop.current = () => {
      cancelAnimationFrame(frame);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setLevel(0);
    };
  }, []);

  useEffect(() => () => stop.current(), []);
  return { state, level, heard, start, stop: () => stop.current() };
}

/** Plays a short two-note chime through the speakers or headphones. */
export async function playChime(): Promise<void> {
  const ctx = new AudioContext();
  const notes = [660, 880];
  notes.forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = f;
    const t = ctx.currentTime + i * 0.35;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.25, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  });
  await new Promise((r) => setTimeout(r, 800));
  await ctx.close();
}

/** The median of three round trips to `probe` (an API call that does little work), in milliseconds. */
export async function measureRoundTrip(probe: () => Promise<unknown>): Promise<number | null> {
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    try {
      await probe();
    } catch {
      return null;
    }
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return Math.round(times[1] ?? times[0] ?? 0);
}
