import { useCallback, useEffect, useRef, useState } from "react";

import type { SaveState } from "@hirevine/ui/blocks/assessment";
import { ApiError, unwrap } from "@hirevine/web-core";
import type { components } from "@hirevine/api-client";

import { api } from "../api";

export type Attempt = components["schemas"]["OaCandidateAttempt"];
export type Question = components["schemas"]["OaCandidateQuestion"];
export type LocalAnswer = { choice: number | null; text: string | null; seq: number };
type Answers = Record<string, LocalAnswer>;

const MCQ_DELAY_MS = 600;
const TEXT_DELAY_MS = 1500;
const RETRY_MS = 5000;
const PREPARING_POLL_MS = 5000;
const POLL_MS = 3000;

const storeKey = (attemptId: string) => `hv-oa-${attemptId}`;

const flagKey = (attemptId: string) => `hv-oa-flags-${attemptId}`;

/** Answers kept on this device, so a lost connection or a closed tab loses nothing that wasn't saved yet. */
function loadLocal(attemptId: string): Answers {
  try {
    return JSON.parse(localStorage.getItem(storeKey(attemptId)) ?? "{}") as Answers;
  } catch {
    return {};
  }
}

function storeLocal(attemptId: string, answers: Answers) {
  try {
    localStorage.setItem(storeKey(attemptId), JSON.stringify(answers));
  } catch {
    /* storage full or blocked: the server copy still counts */
  }
}

/** Server answers merged with this device's: whichever was changed later (higher seq) wins. */
export function merge(server: Attempt["answers"], local: Answers): Answers {
  const out: Answers = {};
  for (const a of server) out[a.question_id] = { choice: a.choice ?? null, text: a.text ?? null, seq: a.seq };
  for (const [id, a] of Object.entries(local)) {
    if (!out[id] || a.seq > out[id].seq) out[id] = a;
  }
  return out;
}

const isNetwork = (e: unknown) => e instanceof TypeError || (e instanceof ApiError && e.status >= 500);

export function answered(a: LocalAnswer | undefined): boolean {
  return !!a && (a.choice !== null || !!a.text?.trim());
}

/** The running assessment: the server's clock, answers saved a moment after each change (and held on the
 *  device while offline), and the hand-in when time runs out. */
export function useAttempt(applicationId: string) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(0); // server clock minus this device's clock
  const synced = useRef<Record<string, number>>({});
  const answersRef = useRef<Answers>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  const attemptRef = useRef<Attempt | null>(null);

  const accept = useCallback((a: Attempt) => {
    offset.current = new Date(a.server_now).getTime() - Date.now();
    attemptRef.current = a;
    setAttempt(a);
    if (a.status === "in_progress") {
      const merged = merge(a.answers, loadLocal(a.id));
      for (const s of a.answers) synced.current[s.question_id] = s.seq;
      answersRef.current = merged;
      setAnswers(merged);
    } else if (a.status === "submitted") {
      localStorage.removeItem(storeKey(a.id));
      localStorage.removeItem(flagKey(a.id));
    }
  }, []);

  const load = useCallback(async (): Promise<Attempt | null> => {
    try {
      const a = await unwrap(api.GET("/v1/assessment/attempts/by-application/{application_id}", { params: { path: { application_id: applicationId } } }));
      accept(a);
      setError(null);
      return a;
    } catch (e) {
      setError(e);
      return null;
    }
  }, [accept, applicationId]);

  // Opening the page on a running attempt is a reconnect: starting again resumes it, and the hiring team
  // sees how many times that happened.
  const resumed = useRef(false);
  useEffect(() => {
    void load().then(async (a) => {
      if (a?.status !== "in_progress" || resumed.current) return;
      resumed.current = true; // once per visit, even when React runs this effect twice in development
      try {
        accept(await unwrap(api.POST("/v1/assessment/attempts/{attempt_id}/start", { params: { path: { attempt_id: a.id } } })));
      } catch {
        /* the attempt from load still shows; the next save or poll catches up */
      }
    });
  }, [load, accept]);

  // The invitation can arrive a moment before the assessment does: look again until it's there.
  const missing = error instanceof ApiError && error.status === 404;
  useEffect(() => {
    if (!missing) return;
    const again = setInterval(() => void load(), PREPARING_POLL_MS);
    return () => clearInterval(again);
  }, [missing, load]);

  const flush = useCallback(async (): Promise<boolean> => {
    const a = attemptRef.current;
    if (!a || a.status !== "in_progress" || flushing.current) return false;
    const pending = Object.entries(answersRef.current).filter(([id, v]) => v.seq > (synced.current[id] ?? -1));
    if (!pending.length) {
      setSaveState("saved");
      return true;
    }
    flushing.current = true;
    setSaveState(navigator.onLine === false ? "offline" : "saving");
    try {
      await unwrap(
        api.PUT("/v1/assessment/attempts/{attempt_id}/answers", {
          params: { path: { attempt_id: a.id } },
          body: { answers: pending.map(([question_id, v]) => ({ question_id, choice: v.choice, text: v.text, seq: v.seq })) },
        }),
      );
      // Kept or skipped as stale, the server now holds this seq or a newer one.
      for (const [id, v] of pending) synced.current[id] = Math.max(synced.current[id] ?? -1, v.seq);
      const more = Object.entries(answersRef.current).some(([id, v]) => v.seq > (synced.current[id] ?? -1));
      setSaveState(more ? "saving" : "saved");
      flushing.current = false;
      if (more) void flush();
      return true;
    } catch (e) {
      flushing.current = false;
      if (e instanceof ApiError && e.status === 409) {
        await load(); // time is up or it was handed in: show where it stands
        return false;
      }
      setSaveState(isNetwork(e) ? "offline" : "error");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), RETRY_MS);
      return false;
    }
  }, [load]);

  const change = useCallback(
    (q: Question, value: { choice?: number; text?: string }) => {
      const a = attemptRef.current;
      if (!a) return;
      const prev = answersRef.current[q.id];
      const next: LocalAnswer = {
        choice: q.kind === "mcq" ? (value.choice ?? null) : null,
        text: q.kind === "open" ? (value.text ?? "") : null,
        seq: (prev?.seq ?? 0) + 1,
      };
      answersRef.current = { ...answersRef.current, [q.id]: next };
      setAnswers(answersRef.current);
      storeLocal(a.id, answersRef.current);
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), q.kind === "mcq" ? MCQ_DELAY_MS : TEXT_DELAY_MS);
    },
    [flush],
  );

  // Coming back to a running attempt: send anything this device kept that the server doesn't have yet.
  useEffect(() => {
    if (attempt?.status === "in_progress") void flush();
  }, [attempt?.id, attempt?.status, flush]);

  // The clock: one tick a second, from the server's time.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Save when the tab is hidden or the connection comes back.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    const onOnline = () => void flush();
    const onOffline = () => setSaveState("offline");
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flush]);

  const secondsLeft = attempt?.deadline_at ? (new Date(attempt.deadline_at).getTime() - (now + offset.current)) / 1000 : null;
  const timeUp = attempt?.status === "in_progress" && secondsLeft !== null && secondsLeft <= 0;

  // Time's up: send what's left, then wait for the server to hand the attempt in (it waits a short grace for
  // saves already on their way, then submits).
  useEffect(() => {
    if (!timeUp) return;
    void flush();
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [timeUp, flush, load]);

  // Questions still being written: look again every few seconds.
  useEffect(() => {
    if (attempt?.status !== "preparing") return;
    const t = setInterval(() => void load(), PREPARING_POLL_MS);
    return () => clearInterval(t);
  }, [attempt?.status, load]);

  const start = useCallback(async () => {
    const a = attemptRef.current;
    if (!a) return;
    accept(await unwrap(api.POST("/v1/assessment/attempts/{attempt_id}/start", { params: { path: { attempt_id: a.id } } })));
  }, [accept]);

  const submit = useCallback(async () => {
    const a = attemptRef.current;
    if (!a) return;
    await flush();
    accept(await unwrap(api.POST("/v1/assessment/attempts/{attempt_id}/submit", { params: { path: { attempt_id: a.id } } })));
  }, [accept, flush]);

  return { attempt, error, answers, saveState, secondsLeft, timeUp, change, start, submit };
}

/** The questions a candidate marked to come back to. A note to themselves: it stays on this device. */
export function useFlags(attemptId: string): [string[], (questionId: string) => void] {
  const [flags, setFlags] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(flagKey(attemptId)) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const toggle = (questionId: string) => {
    const next = flags.includes(questionId) ? flags.filter((f) => f !== questionId) : [...flags, questionId];
    setFlags(next);
    try {
      localStorage.setItem(flagKey(attemptId), JSON.stringify(next));
    } catch {
      /* storage full or blocked: the flags last as long as the page */
    }
  };
  return [flags, toggle];
}
