import { CompressionStream, DecompressionStream } from "node:stream/web";
import {
  IDBCursor,
  IDBCursorWithValue,
  IDBDatabase,
  IDBFactory,
  IDBIndex,
  IDBKeyRange,
  IDBObjectStore,
  IDBOpenDBRequest,
  IDBRequest,
  IDBTransaction,
  IDBVersionChangeEvent,
} from "fake-indexeddb";
import { builtinEnvironments } from "vite-plus/test/runtime";
import type { Environment } from "vite-plus/test/runtime";

const happyDom = builtinEnvironments["happy-dom"];

/**
 * Happy DOM plus the browser globals it lacks: IndexedDB and the compression streams.
 *
 * They belong here rather than in a setup file. When a test file finishes, Vitest
 * deletes every global added since its environment was set up, but a document load
 * the file started may still be running and needs them.
 */
export default {
  ...happyDom,
  name: "browser",
  async setup(global, options) {
    const environment = await happyDom.setup(global, options);
    Object.assign(global, {
      CompressionStream,
      DecompressionStream,
      indexedDB: new IDBFactory(),
      IDBCursor,
      IDBCursorWithValue,
      IDBDatabase,
      IDBFactory,
      IDBIndex,
      IDBKeyRange,
      IDBObjectStore,
      IDBOpenDBRequest,
      IDBRequest,
      IDBTransaction,
      IDBVersionChangeEvent,
    });
    return environment;
  },
} satisfies Environment;
