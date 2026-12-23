import { expect, it, vi } from "vitest";

import { reloadOnNewVersion } from "./new-version";

function tab(storage: Partial<Storage> = fakeStorage()) {
  const reload = vi.fn();
  const win = Object.assign(new EventTarget(), { sessionStorage: storage, location: { reload } });
  reloadOnNewVersion(win as unknown as Window);
  return { reload, fail: () => win.dispatchEvent(new Event("vite:preloadError", { cancelable: true })) };
}

function fakeStorage(): Partial<Storage> {
  const kept = new Map<string, string>();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
}

it("reloads when a screen's file is gone, and keeps the error off the page", () => {
  const { reload, fail } = tab();
  const shown = fail();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(shown).toBe(false);
});

it("doesn't reload again if the reload didn't help", () => {
  const { reload, fail } = tab();
  fail();
  expect(fail()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("never loops when storage is blocked", () => {
  const blocked = () => {
    throw new Error("denied");
  };
  const { reload, fail } = tab({ getItem: blocked, setItem: blocked });
  fail();
  expect(reload).not.toHaveBeenCalled();
});
