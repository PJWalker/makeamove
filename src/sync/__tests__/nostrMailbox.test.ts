import { describe, expect, it, vi } from "vite-plus/test";
import { arrayOf, isNumber, isString, objectOf, optional } from "../../lib/guards";
import { MAX_UPDATE_BYTES } from "../nostrChunk";
import { NOSTR_EVENT_KIND } from "../nostrCrypto";
import openNostrMailbox from "../nostrMailbox";
import type { RelaySocket } from "../nostrMailbox";

const isStoredEvent = objectOf({
  id: isString,
  kind: isNumber,
  tags: arrayOf(arrayOf(isString)),
});

const isFilter = objectOf({
  kinds: optional(arrayOf(isNumber)),
  "#x": optional(arrayOf(isString)),
});

interface FakeSocket extends RelaySocket {
  readonly sent: string[];
  closed: boolean;
  open: () => void;
  emit: (type: string, arg?: { data: unknown }) => void;
}

function parseArray(data: string): unknown[] {
  const parsed: unknown = JSON.parse(data);
  return Array.isArray(parsed) ? parsed : [];
}

function createFakeRelay() {
  const stored: { id: string; kind: number; tags: string[][]; [key: string]: unknown }[] = [];
  const sockets = new Set<FakeSocket>();
  let rejectWith: string | null = null;

  function connect(): FakeSocket {
    const listeners = new Map<string, ((event: { data: unknown }) => void)[]>();
    const sent: string[] = [];
    let readyState = 0;
    let closed = false;

    const emit = (type: string, arg?: { data: unknown }) => {
      const event = arg ?? { data: undefined };
      for (const fn of listeners.get(type) ?? []) fn(event);
    };

    const socket: FakeSocket = {
      get readyState() {
        return readyState;
      },
      get closed() {
        return closed;
      },
      set closed(value) {
        closed = value;
      },
      sent,
      emit,
      addEventListener(type: string, listener: (event: { data: unknown }) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
      open() {
        if (closed || readyState === 1) return;
        readyState = 1;
        emit("open");
      },
      send(data: string) {
        sent.push(data);
        const [type, first, second] = parseArray(data);
        if (type === "REQ" && isString(first) && isFilter(second)) {
          const tag = second["#x"]?.[0];
          for (const event of stored) {
            if (
              second.kinds?.includes(event.kind) &&
              event.tags.some((t) => t[0] === "x" && t[1] === tag)
            ) {
              emit("message", { data: JSON.stringify(["EVENT", first, event]) });
            }
          }
          emit("message", { data: JSON.stringify(["EOSE", first]) });
          return;
        }
        if (type === "EVENT" && isStoredEvent(first)) {
          if (rejectWith !== null) {
            emit("message", { data: JSON.stringify(["OK", first.id, false, rejectWith]) });
            return;
          }
          stored.push(first);
          emit("message", { data: JSON.stringify(["OK", first.id, true, ""]) });
          for (const other of sockets) {
            if (other.readyState !== 1) continue;
            const req = other.sent
              .map((m) => parseArray(m))
              .find((msg) => msg[0] === "REQ" && isString(msg[1]));
            if (req && isString(req[1])) {
              other.emit("message", { data: JSON.stringify(["EVENT", req[1], first]) });
            }
          }
        }
      },
      close() {
        if (closed) return;
        closed = true;
        readyState = 3;
        sockets.delete(socket);
        emit("close");
      },
    };
    sockets.add(socket);
    return socket;
  }

  return {
    stored,
    sockets,
    connect,
    openAll() {
      for (const s of sockets) s.open();
    },
    setRejectWith(reason: string | null) {
      rejectWith = reason;
    },
  };
}

describe("openNostrMailbox", () => {
  it("stores encrypted events across sessions and deduplicates across relays", async () => {
    const relayA = createFakeRelay();
    const relayB = createFakeRelay();
    const relays = new Map([
      ["wss://a.example", relayA],
      ["wss://b.example", relayB],
    ]);
    const createSocket = (url: string) => relays.get(url)!.connect();
    const urls = [...relays.keys()];

    // Peer 1 connects, publishes an update, and disconnects.
    const m1 = await openNostrMailbox("camp1", "shared-room-key-1234", {
      relays: urls,
      redundancy: 2,
      createSocket,
    });
    const receivedBy1: Uint8Array[] = [];
    m1.onUpdate = (_, u) => receivedBy1.push(u);
    relayA.openAll();
    relayB.openAll();

    const payload = new Uint8Array([10, 20, 30, 40]);
    await m1.publish("camp1", payload);
    // Stored as kind 4217 on both relays, never echoed back to sender.
    expect(relayA.stored).toHaveLength(1);
    expect(relayB.stored).toHaveLength(1);
    expect(relayA.stored[0]!.kind).toBe(NOSTR_EVENT_KIND);
    expect(receivedBy1).toHaveLength(0);
    m1.close();

    // Peer 2 connects later while Peer 1 is offline; receives the update once despite 2 relays.
    const m2 = await openNostrMailbox("camp1", "shared-room-key-1234", {
      relays: urls,
      redundancy: 2,
      createSocket,
    });
    const receivedBy2: { guid: string; update: Uint8Array }[] = [];
    m2.onUpdate = (guid, update) => receivedBy2.push({ guid, update });
    relayA.openAll();
    relayB.openAll();
    await m2.whenReady;

    expect(receivedBy2).toEqual([{ guid: "camp1", update: payload }]);
    m2.close();
  });

  it("queues publishes made before sockets open and flushes on open", async () => {
    const relay = createFakeRelay();
    const m = await openNostrMailbox("camp1", "shared-room-key-1234", {
      relays: ["wss://a.example"],
      redundancy: 1,
      createSocket: () => relay.connect(),
    });
    await m.publish("camp1", new Uint8Array([7, 8, 9]));
    expect(relay.stored).toHaveLength(0);

    relay.openAll();
    expect(relay.stored).toHaveLength(1);
    m.close();
  });

  it("retires terminally rejected relays and skips oversized updates", async () => {
    const relay = createFakeRelay();
    relay.setRejectWith("blocked: not allowed");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const m = await openNostrMailbox("camp1", "shared-room-key-1234", {
        relays: ["wss://a.example"],
        redundancy: 1,
        createSocket: () => relay.connect(),
      });
      const [socket] = [...relay.sockets];
      relay.openAll();

      // Oversized update is skipped with a single error log.
      await m.publish("camp1", new Uint8Array(MAX_UPDATE_BYTES + 1));
      expect(errorLog).toHaveBeenCalledTimes(1);

      // Normal update hits terminal rejection -> socket is closed & retired.
      await m.publish("camp1", new Uint8Array([1, 2, 3]));
      expect(socket!.closed).toBe(true);
      m.close();
    } finally {
      errorLog.mockRestore();
    }
  });
});
