// Every test file gets IndexedDB: a y-indexeddb load started in one file can
// settle after the next file's VM context starts (under `pool: "vmThreads"`).
import "fake-indexeddb/auto";
import { CompressionStream, DecompressionStream } from "node:stream/web";

// Happy DOM's VM context (under `pool: "vmThreads"`) omits Node's Web Streams
// compression globals; expose them so backup encode/decode tests see the same
// globals as browsers and non-VM pools.
if (typeof globalThis.CompressionStream === "undefined") {
  Object.defineProperty(globalThis, "CompressionStream", {
    value: CompressionStream,
    configurable: true,
    writable: true,
  });
}
if (typeof globalThis.DecompressionStream === "undefined") {
  Object.defineProperty(globalThis, "DecompressionStream", {
    value: DecompressionStream,
    configurable: true,
    writable: true,
  });
}
