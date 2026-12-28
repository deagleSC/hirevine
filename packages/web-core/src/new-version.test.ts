// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { reloadIfOutdated, reloadOnNewVersion } from "./new-version";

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

it("does not reload again if the reload did not help", () => {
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

const page = (script: string) => `<html><head><script type="module" src="${script}"></script></head></html>`;

function crashed(live: () => Promise<Response>, storage = fakeStorage()) {
  const reload = vi.fn();
  const document = new DOMParser().parseFromString(page("/assets/index-old.js"), "text/html");
  const win = { document, sessionStorage: storage, location: { reload } } as unknown as Window;
  return { reload, check: () => reloadIfOutdated(win, live) };
}

it("reloads a crashed tab once when a newer version is live", async () => {
  const { reload, check } = crashed(() => Promise.resolve(new Response(page("/assets/index-new.js"))));
  expect(await check()).toBe(true);
  expect(await check()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

it.each([
  ["it already runs the live version", () => Promise.resolve(new Response(page("/assets/index-old.js")))],
  ["the site does not answer", () => Promise.reject(new TypeError("offline"))],
  ["the site answers with an error", () => Promise.resolve(new Response(page("/assets/index-new.js"), { status: 500 }))],
])("leaves a crash on screen when %s", async (_, live) => {
  const { reload, check } = crashed(live);
  expect(await check()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
