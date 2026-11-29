import { describe, expect, it, vi } from "vite-plus/test";
import { Doc, applyUpdate, encodeStateAsUpdate } from "yjs";
import type { Mailbox } from "../mailbox";
import MailboxSync from "../mailboxSync";
import SyncSession from "../session";
import { MemoryRoom } from "./memoryRoom";

function fakeMailbox() {
  const published: { guid: string; update: Uint8Array }[] = [];
  const { promise: whenReady, resolve: resolveReady } = Promise.withResolvers<undefined>();
  let closed = false;
  const mailbox: Mailbox = {
    onUpdate: null,
    whenReady,
    publish(guid, update) {
      published.push({ guid, update: new Uint8Array(update) });
      return Promise.resolve();
    },
    close() {
      closed = true;
    },
  };
  return {
    mailbox,
    published,
    resolveReady: () => {
      resolveReady(undefined);
    },
    isClosed: () => closed,
  };
}

describe("MailboxSync", () => {
  it("debounces and merges rapid local edits, and flushes on destroy", async () => {
    vi.useFakeTimers();
    try {
      const { mailbox, published, resolveReady } = fakeMailbox();
      const remote = Symbol("remote");
      const doc = new Doc({ guid: "camp" });
      const sync = new MailboxSync(mailbox, remote, { debounceMs: 500, maxWaitMs: 2000 });
      sync.attach(doc);
      resolveReady();
      await Promise.resolve();

      doc.on("update", (u, origin) => {
        sync.record(doc.guid, u, origin);
      });
      doc.getMap("m").set("a", 1);
      doc.getMap("m").set("b", 2);
      expect(published).toHaveLength(0);

      vi.advanceTimersByTime(500);
      expect(published).toHaveLength(1);

      // Verify the single merged update contains both edits.
      const copy = new Doc({ guid: "camp" });
      applyUpdate(copy, published[0]!.update);
      expect(copy.getMap("m").toJSON()).toEqual({ a: 1, b: 2 });

      // Edit right before destroy flushes immediately.
      doc.getMap("m").set("c", 3);
      sync.destroy();
      expect(published).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("buffers updates for unloaded subdocuments until they attach", () => {
    const { mailbox } = fakeMailbox();
    const remote = Symbol("remote");
    const sync = new MailboxSync(mailbox, remote);

    const source = new Doc({ guid: "camp/note-1" });
    source.getText("body").insert(0, "Between-session prep");
    mailbox.onUpdate?.("camp/note-1", encodeStateAsUpdate(source));

    // Subdoc opens later: buffered update applies immediately.
    const subdoc = new Doc({ guid: "camp/note-1" });
    sync.attach(subdoc);
    expect(subdoc.getText("body").toJSON()).toBe("Between-session prep");
    sync.destroy();
  });

  it("reconciles unpublished local state after whenReady, without re-publishing relay state", async () => {
    const { mailbox, published, resolveReady } = fakeMailbox();
    const remote = Symbol("remote");
    const doc = new Doc({ guid: "camp" });
    doc.getMap("meta").set("name", "The Lost Barrows");

    const sync = new MailboxSync(mailbox, remote);
    sync.attach(doc);
    resolveReady();
    await Promise.resolve();
    expect(published).toHaveLength(1);

    // Second device already receives that state before whenReady -> publishes nothing.
    const second = fakeMailbox();
    const doc2 = new Doc({ guid: "camp" });
    const sync2 = new MailboxSync(second.mailbox, remote);
    sync2.attach(doc2);
    second.mailbox.onUpdate?.("camp", published[0]!.update);
    second.resolveReady();
    await Promise.resolve();
    expect(second.published).toHaveLength(0);
    expect(doc2.getMap("meta").get("name")).toBe("The Lost Barrows");

    sync.destroy();
    sync2.destroy();
  });

  it("skips blob channel traffic in SyncSession", async () => {
    const room = new MemoryRoom();
    const { mailbox, published, resolveReady } = fakeMailbox();
    const doc = new Doc({ guid: "camp" });
    const session = new SyncSession(doc, room.join("a"), mailbox);
    resolveReady();
    await Promise.resolve();

    session.sendBlob(new Uint8Array([1, 2, 3, 4]));
    await room.settle();
    session.destroy();
    expect(published).toHaveLength(0);
  });
});
