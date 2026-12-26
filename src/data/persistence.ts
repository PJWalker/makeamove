import { IndexeddbPersistence, storeState } from "y-indexeddb";
import type * as Y from "yjs";
import { notify } from "../lib/notices";

/*
 * Yjs documents kept on this device. y-indexeddb says nothing when the
 * browser refuses: a database it can't open never finishes loading, and an
 * edit there's no room for is dropped. These say so, and keep trying to save.
 */

/** How long after a failed save to try again, in ms. */
const RETRY_MS = 15_000;

/** Tell the player their work isn't being kept, and why. */
function reportUnsaved(error: DOMException | null) {
  console.error("Couldn't save to this device", error);
  notify({
    text:
      error?.name === "QuotaExceededError"
        ? "This device is out of storage, so your latest changes aren't being saved. Free some space, and they will be."
        : "Your latest changes couldn't be saved on this device. Make a Move will keep trying.",
  });
}

/** Say so when a change can't be saved, and store the whole document again later, since what was dropped isn't kept anywhere else. */
async function watchSaves(name: string, persistence: IndexeddbPersistence) {
  let database: IDBDatabase;
  try {
    database = await persistence._db;
  } catch (error) {
    console.error(`Couldn't open ${name} on this device`, error);
    return;
  }
  let retry: ReturnType<typeof globalThis.setTimeout> | undefined;
  persistence.doc.on("destroy", () => {
    clearTimeout(retry);
  });
  // Running out of room aborts the transaction, often after its requests have succeeded; both bubble up to here.
  database.addEventListener("abort", ({ target }) => {
    if (persistence._destroyed) return;
    reportUnsaved(target instanceof IDBTransaction ? target.error : null);
    clearTimeout(retry);
    retry = globalThis.setTimeout(() => {
      if (!persistence._destroyed) void storeState(persistence);
    }, RETRY_MS);
  });
}

/** Keep `document` in the database `name` on this device, saying so if a change can't be saved. */
export function persist(name: string, document: Y.Doc): IndexeddbPersistence {
  const persistence = new IndexeddbPersistence(name, document);
  void watchSaves(name, persistence);
  return persistence;
}

/** Wait for a document's stored contents; rejects if the browser won't open its database. */
export async function whenLoaded(persistence: IndexeddbPersistence): Promise<void> {
  await persistence._db;
  await persistence.whenSynced;
}
