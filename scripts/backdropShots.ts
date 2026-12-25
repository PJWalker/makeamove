import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import type { Page } from "playwright";
// eslint-disable-next-line import/avoid-importing-barrel-files
import { createServer } from "vite-plus";
import { SCENE_KINDS } from "../src/lobby/backdropParams";
import type { SceneKind } from "../src/lobby/backdropParams";

/*
 * Screenshots lobby backdrops at 1280x720 on the real GPU, several at once, without opening a
 * window. Needs Google Chrome.
 *
 *   npm run shots:backdrop -- <folder> <kind:seed>... [--settle=10000] [--pages=4]
 *
 * Saves <folder>/<kind>-<seed>.png. `--settle` is how long each scene runs before its picture.
 */

const DEFAULT_SETTLE_MS = 10_000;
const DEFAULT_PAGES = 4;

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const option = (name: string, fallback: number): number => {
  const flag = `--${name}=`;
  const given = args.find((arg) => arg.startsWith(flag));
  return given === undefined ? fallback : Number(given.slice(flag.length));
};
const [folder, ...scenes] = args.filter((arg) => !arg.startsWith("--"));
if (folder === undefined || scenes.length === 0)
  throw new Error("Give a folder to save in and at least one scene, such as harbour:2");

const isSceneKind = (kind: string | undefined): kind is SceneKind =>
  SCENE_KINDS.some((known) => known === kind);
const jobs = scenes.map((scene) => {
  const [kind, seed] = scene.split(":");
  if (!isSceneKind(kind) || !seed)
    throw new Error(`"${scene}" isn't <kind>:<seed>, with a kind from ${SCENE_KINDS.join(", ")}`);
  return { kind, seed };
});
const settle = option("settle", DEFAULT_SETTLE_MS);
const output = path.resolve(folder);
await mkdir(output, { recursive: true });

const server = await createServer({
  root,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
try {
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error("Could not find Vite's local address");

  /** Takes scenes off the shared list until none are left. */
  const work = async (page: Page): Promise<void> => {
    const job = jobs.shift();
    if (!job) return;
    const file = path.resolve(output, `${job.kind}-${job.seed}.png`);
    const query = new URLSearchParams({ backdrop: job.kind, seed: job.seed });
    await page.goto(`${url}?${query.toString()}`);
    await page.waitForTimeout(settle);
    await page.screenshot({ path: file });
    console.log(file);
    await work(page);
  };

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const pages = Math.min(option("pages", DEFAULT_PAGES), jobs.length);
    await Promise.all(
      Array.from({ length: pages }, async () => {
        await work(await browser.newPage({ viewport: { width: 1280, height: 720 } }));
      }),
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
