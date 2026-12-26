import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Doc } from "yjs";
import { notices } from "../../lib/notices";
import { persist, whenLoaded } from "../persistence";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  notices.value = [];
});

/** What another tab would load of a document. */
async function stored(name: string) {
  const doc = new Doc();
  const persistence = persist(name, doc);
  await whenLoaded(persistence);
  await persistence.destroy();
  return doc.getMap("m").toJSON();
}

describe("persist", () => {
  it("fails to load, rather than never finishing, when the browser refuses", async () => {
    const persistence = persist("refused", new Doc());
    await persistence.whenSynced;
    persistence._db = Promise.reject(new DOMException("denied", "SecurityError"));
    await expect(whenLoaded(persistence)).rejects.toThrow("denied");
  });

  it("says when a change can't be saved, and saves it later", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const doc = new Doc();
    const persistence = persist("full", doc);
    await whenLoaded(persistence);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // As a full disk does it: the write goes through, then its transaction is undone.
    const add = Reflect.get(IDBObjectStore.prototype, "add");
    const adding = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(function fail(
      this: IDBObjectStore,
      value: unknown,
    ) {
      const request = add.call(this, value);
      request.addEventListener("success", () => {
        this.transaction.abort();
      });
      return request;
    });
    doc.getMap("m").set("a", 1);
    expect(adding).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(notices.value).toHaveLength(1);
    });
    expect(await stored("full")).toEqual({});
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    await vi.waitFor(async () => {
      expect(await stored("full")).toEqual({ a: 1 });
    });
    await persistence.destroy();
  });
});
