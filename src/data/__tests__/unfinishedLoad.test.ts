import { afterAll, expect, it } from "vite-plus/test";
import { IndexeddbPersistence } from "y-indexeddb";
import { Doc } from "yjs";

/** Long enough for Vitest to tear the file down while loads are still running. */
const LOADING_MS = 200;

/*
 * Many modules start loading a document as they're imported, so a short test file
 * can finish before its loads do. Vitest then deletes the globals the file added,
 * and a load that misses one fails the whole run with an unhandled error.
 */
afterAll(() => {
  const end = performance.now() + LOADING_MS;
  const loads: IndexeddbPersistence[] = [];
  const load = () => {
    loads.push(new IndexeddbPersistence("unfinished-load", new Doc()));
    if (performance.now() < end) setImmediate(load);
  };
  load();
});

it("leaves loads running after the file ends", () => {
  expect(indexedDB).toBeDefined();
});
