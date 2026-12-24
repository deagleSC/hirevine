// Draws every app's icons from the brand mark (docs/design-system/logos/hirevine-mark.svg). Run it after the mark changes.
//
//   pnpm icons
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

import { chromium } from "@playwright/test";

const ROOT = new URL("..", import.meta.url).pathname;
const MARK = `${ROOT}docs/design-system/logos/hirevine-mark.svg`;
const APPS = ["marketing", "manager", "candidate", "admin"];

const mark = await readFile(MARK, "utf8");
// Phones cut their own corners, so there the orange fills the whole square.
const square = mark.replace('rx="16"', "");
if (square === mark) throw new Error("The mark's rounded square has changed: update how its corners are removed.");

const browser = await chromium.launch();

/** `scale` is the mark's size within the picture. Whatever is around it is orange too. */
async function png(svg, size, scale = 1) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:${scale < 1 ? "#DF6035" : "transparent"}">
    <img src="${src}" style="width:${scale * 100}vw;height:${scale * 100}vw"></body>`);
  await page.waitForFunction(() => document.images[0].complete);
  const picture = await page.screenshot({ omitBackground: true });
  await page.close();
  return picture;
}

/** An .ico that holds PNGs, which every current browser reads. */
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.data)]);
}

try {
  const files = {
    "favicon.ico": ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(mark, size) })))),
    "apple-touch-icon.png": await png(square, 180),
    "icon-192.png": await png(mark, 192),
    "icon-512.png": await png(mark, 512),
    // Android may cut a maskable icon down to a circle 80% wide, so the sprout stays well inside it.
    "icon-maskable-512.png": await png(square, 512, 0.8),
  };
  for (const app of APPS) {
    const out = `${ROOT}apps/${app}/public`;
    await mkdir(out, { recursive: true });
    await copyFile(MARK, `${out}/favicon.svg`);
    for (const [name, data] of Object.entries(files)) await writeFile(`${out}/${name}`, data);
    console.log(`  ${app}`);
  }
} finally {
  await browser.close();
}
