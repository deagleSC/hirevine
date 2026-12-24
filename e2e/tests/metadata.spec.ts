import { expect, test, type APIRequestContext } from "@playwright/test";

import { CANDIDATE, MANAGER } from "./helpers";

// What search engines, link previews and home screens read. Nobody sees these on the page, so nobody notices when
// they go stale.
const ADMIN = "http://localhost:5175";
const MARKETING = "http://localhost:3002";
const ICONS = ["/favicon.ico", "/favicon.svg", "/apple-touch-icon.png"];

/** Everything the manifest and the head point to is really there, and is a picture rather than the app's own page. */
async function expectIcons(request: APIRequestContext, site: string) {
  const manifest = await (await request.get(`${site}/manifest.webmanifest`)).json();
  const paths = [...ICONS, ...manifest.icons.map((i: { src: string }) => i.src)];
  for (const path of new Set<string>(paths)) {
    const reply = await request.get(`${site}${path}`);
    expect(reply.status(), path).toBe(200);
    expect(reply.headers()["content-type"], path).toMatch(/^image\//);
  }
}

test("every page in the sitemap has its own title, description, address and preview", async ({ page, request }) => {
  const sitemap = await (await request.get(`${MARKETING}/sitemap.xml`)).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => new URL(loc!).pathname);
  expect(paths.length).toBeGreaterThan(5);

  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const path of paths) {
    await page.goto(`${MARKETING}${path}`);
    const content = (selector: string) => page.locator(selector).first().getAttribute("content");
    const title = await page.title();
    const description = (await content('meta[name="description"]'))!;
    titles.add(title);
    descriptions.add(description);
    expect(title, path).toContain("Hirevine");
    expect(title.length, `${path}: the title is cut off in results`).toBeLessThanOrEqual(60);
    expect(description.length, `${path}: the description is cut off in results`).toBeLessThanOrEqual(160);
    await expect(page.locator("h1"), path).toHaveCount(1);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(path);
    expect(await content('meta[property="og:title"]')).toBe(title);
    expect(new URL((await content('meta[property="og:url"]'))!).pathname).toBe(path);
    const picture = new URL((await content('meta[property="og:image"]'))!).pathname;
    expect((await request.get(`${MARKETING}${picture}`)).headers()["content-type"], picture).toBe("image/png");
  }
  expect(titles.size).toBe(paths.length);
  expect(descriptions.size).toBe(paths.length);
});

test("a page that doesn't exist stays out of search results", async ({ page }) => {
  const reply = await page.goto(`${MARKETING}/no-such-page`);
  expect(reply!.status()).toBe(404);
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

for (const [name, site, listed] of [["marketing", MARKETING, true], ["manager", MANAGER, false], ["candidate", CANDIDATE, true], ["admin", ADMIN, false]] as const) {
  test(`the ${name} site has its icons, manifest and robots.txt`, async ({ page, request }) => {
    await expectIcons(request, site);
    expect(await (await request.get(`${site}/robots.txt`)).text()).toMatch(/^User-Agent: \*$/im);
    await page.goto(site);
    // The candidate app's rule is per page, so it is a header: see its vercel.json.
    await expect(page.locator('meta[name="robots"][content^="noindex"]')).toHaveCount(listed ? 0 : 1);
  });
}
