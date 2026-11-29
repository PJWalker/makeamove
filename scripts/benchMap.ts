import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite-plus";

/*
 * Times the scene renderer on a big battlemap with 240 tokens and 320 walls
 * (scripts/bench/mapScene.ts), in headless Chromium with software WebGL.
 * Prints the numbers as JSON, and saves a close-up of the map to
 * `--shot <file>` if asked. Software rendering is slow, so compare runs on
 * the same machine rather than reading the numbers as real frame rates.
 */

const root = resolve(import.meta.dirname, "..");
const shotIndex = process.argv.indexOf("--shot");
const shot = shotIndex === -1 ? null : process.argv[shotIndex + 1];

const server = await createServer({
  root,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
try {
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("Could not find Vite's local port");
  const browser = await chromium.launch({
    ...(process.env["CHROME_BIN"] ? { executablePath: process.env["CHROME_BIN"] } : {}),
    args: [
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on("console", (message) => {
      if (message.type() === "error") console.error(message.text());
    });
    await page.goto(`http://127.0.0.1:${address.port}/scripts/bench/mapScene.ts`, {
      waitUntil: "domcontentloaded",
    });
    const result: unknown = await page.evaluate(
      `(async () => (await import("/scripts/bench/mapScene.ts")).run())()`,
    );
    console.log(JSON.stringify(result, null, 2));
    if (shot)
      writeFileSync(
        shot,
        await page.screenshot({ clip: { x: 500, y: 250, width: 600, height: 400 } }),
      );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
