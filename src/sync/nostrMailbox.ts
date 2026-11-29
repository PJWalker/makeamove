import { schnorr } from "@noble/secp256k1";
import { defaultRelayUrls } from "trystero/nostr";
import { isNumber, isString, objectOf } from "../lib/guards";
import type { Mailbox } from "./mailbox";
import {
  ChunkAssembler,
  NOSTR_EVENT_KIND,
  createSignedEvent,
  decryptFrame,
  deriveRoomCrypto,
  encryptFrame,
  selectRelays,
  splitFrames,
  toHex,
} from "./nostrCrypto";
import type { RoomCrypto } from "./nostrCrypto";

/*
 * Store-and-forward Nostr mailbox for a single room (campaign or GM vault).
 * Connects to a deterministic subset of public Nostr relays so every member of
 * a room hits the same relays, fetches stored encrypted Yjs deltas on open, and
 * publishes new encrypted deltas as NIP-01 regular events.
 */

const DEFAULT_REDUNDANCY = 5;
const MAX_QUERY_LIMIT = 500;
const INITIAL_RECONNECT_MS = 2000;
const MAX_RECONNECT_MS = 60_000;
const RATE_LIMIT_BACKOFF_MS = 30_000;
const DEFAULT_READY_TIMEOUT_MS = 3000;
const MAX_QUEUED_EVENTS = 64;
const RANDOM_ID_BYTES = 8;
const WS_OPEN = 1;

const TERMINAL_REJECTION = /^(blocked|restricted|auth-required|pow):/;

export interface RelaySocket {
  readonly readyState: number;
  send: (data: string) => void;
  close: () => void;
  addEventListener: {
    (type: "close" | "error" | "open", listener: () => void): void;
    (type: "message", listener: (event: { data: unknown }) => void): void;
  };
}

export interface NostrMailboxOptions {
  /** Relay URLs to pick from; defaults to Trystero's Nostr relay list. */
  relays?: readonly string[];
  /** Number of relays to connect to for redundancy. */
  redundancy?: number;
  /** WebSocket factory; defaults to the browser's `WebSocket`. */
  createSocket?: (url: string) => RelaySocket;
  /** Initial reconnect delay after a socket closes. */
  reconnectDelayMs?: number;
  /** Maximum time to wait for an initial EOSE before resolving `whenReady`. */
  readyTimeoutMs?: number;
}

interface RelayState {
  readonly url: string;
  socket: RelaySocket | null;
  retired: boolean;
  backoffUntil: number;
  reconnectMs: number;
  reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null;
}

const isRawEvent = objectOf({
  id: isString,
  kind: isNumber,
  content: isString,
  tags: (v): v is unknown[] => Array.isArray(v),
});

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

function isMatchingEvent(
  value: unknown,
  roomTag: string,
): value is { id: string; kind: number; content: string; tags: unknown[] } {
  if (!isRawEvent(value) || value.kind !== NOSTR_EVENT_KIND) return false;
  return value.tags.some((tag) => Array.isArray(tag) && tag[0] === "x" && tag[1] === roomTag);
}

function parseRelayMessage(raw: unknown): unknown[] | null {
  if (!isString(raw)) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && isString(parsed[0]) ? parsed : null;
  } catch {
    return null;
  }
}

function retireRelay(relay: RelayState) {
  relay.retired = true;
  if (relay.reconnectTimer !== null) {
    clearTimeout(relay.reconnectTimer);
    relay.reconnectTimer = null;
  }
  try {
    relay.socket?.close();
  } catch {
    // Ignore close errors.
  }
  relay.socket = null;
}

function handleRejection(relay: RelayState, reason: string, closeOnNonTerminal: boolean) {
  if (TERMINAL_REJECTION.test(reason)) {
    retireRelay(relay);
    return;
  }
  if (reason.startsWith("rate-limited:")) {
    relay.backoffUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
  }
  if (closeOnNonTerminal) {
    try {
      relay.socket?.close();
    } catch {
      // Ignore close errors.
    }
  }
}

class NostrMailboxClient implements Mailbox {
  readonly whenReady: Promise<unknown>;
  private readonly roomCrypto: RoomCrypto;
  private readonly secretKey: Uint8Array;
  private readonly pubkeyHex: string;
  private readonly subId: string;
  private readonly createSocket: (url: string) => RelaySocket;
  private readonly initialReconnectMs: number;
  private readonly seenIds = new Set<string>();
  private readonly warnedOversized = new Set<string>();
  private readonly assembler = new ChunkAssembler();
  private readonly pendingOutbound: string[] = [];
  private readonly earlyInbound: { guid: string; update: Uint8Array }[] = [];
  private readonly inFlight = new Set<Promise<void>>();
  private readonly relays: RelayState[] = [];
  private onUpdateHandler: ((guid: string, update: Uint8Array) => void) | null = null;
  private closed = false;
  private readyResolved = false;
  private readonly resolveReady: (value: undefined) => void;
  private readyTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  constructor(roomCrypto: RoomCrypto, urls: readonly string[], options: NostrMailboxOptions) {
    this.roomCrypto = roomCrypto;
    const keys = schnorr.keygen();
    this.secretKey = keys.secretKey;
    this.pubkeyHex = toHex(keys.publicKey);
    this.subId = randomHex(RANDOM_ID_BYTES);
    this.createSocket = options.createSocket ?? ((url: string) => new WebSocket(url));
    this.initialReconnectMs = options.reconnectDelayMs ?? INITIAL_RECONNECT_MS;

    const deferred = Promise.withResolvers<undefined>();
    this.whenReady = deferred.promise;
    this.resolveReady = deferred.resolve;

    const readyTimeoutMs = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
    if (urls.length === 0) {
      this.finishReady();
    } else {
      this.readyTimer = globalThis.setTimeout(() => {
        this.finishReady();
      }, readyTimeoutMs);
    }

    for (const url of urls) {
      const relay: RelayState = {
        url,
        socket: null,
        retired: false,
        backoffUntil: 0,
        reconnectMs: this.initialReconnectMs,
        reconnectTimer: null,
      };
      this.relays.push(relay);
      this.connectRelay(relay);
    }
  }

  get onUpdate() {
    return this.onUpdateHandler;
  }

  set onUpdate(handler) {
    this.onUpdateHandler = handler;
    if (handler && this.earlyInbound.length > 0 && !this.closed) {
      const queued = this.earlyInbound.splice(0);
      for (const item of queued) handler(item.guid, item.update);
    }
  }

  publish = async (guid: string, update: Uint8Array): Promise<void> => {
    if (this.closed) return;
    const batchId = randomHex(RANDOM_ID_BYTES);
    const frames = splitFrames(guid, update, batchId);
    if (frames.length === 0) {
      if (!this.warnedOversized.has(guid)) {
        this.warnedOversized.add(guid);
        console.error(
          `Nostr mailbox: skipping oversized update for ${guid} (${String(update.byteLength)} bytes)`,
        );
      }
      return;
    }
    const events = await Promise.all(
      frames.map(async (frame) => {
        const content = await encryptFrame(this.roomCrypto, frame);
        return createSignedEvent({
          roomTag: this.roomCrypto.roomTag,
          content,
          secretKey: this.secretKey,
          pubkeyHex: this.pubkeyHex,
        });
      }),
    );
    if (this.isClosed()) return;
    for (const event of events) {
      this.seenIds.add(event.id);
      this.sendWire(JSON.stringify(["EVENT", event]));
    }
  };

  private isClosed() {
    return this.closed;
  }

  close = () => {
    if (this.closed) return;
    this.closed = true;
    this.finishReady();
    this.pendingOutbound.length = 0;
    this.earlyInbound.length = 0;
    this.assembler.clear();
    for (const relay of this.relays) {
      if (relay.reconnectTimer !== null) {
        clearTimeout(relay.reconnectTimer);
        relay.reconnectTimer = null;
      }
      try {
        relay.socket?.close();
      } catch {
        // Socket may already be closed.
      }
      relay.socket = null;
    }
  };

  private finishReady() {
    if (this.readyResolved) return;
    this.readyResolved = true;
    if (this.readyTimer !== null) {
      clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
    if (this.inFlight.size === 0) {
      this.resolveReady(undefined);
    } else {
      void Promise.all(this.inFlight).then(() => {
        this.resolveReady(undefined);
      });
    }
  }

  private sendWire(wire: string) {
    const now = Date.now();
    let sent = 0;
    for (const relay of this.relays) {
      if (relay.retired || relay.backoffUntil > now) continue;
      if (relay.socket?.readyState !== WS_OPEN) continue;
      try {
        relay.socket.send(wire);
        sent += 1;
      } catch {
        // Ignore transient send errors; socket close handler will reconnect.
      }
    }
    if (sent === 0) {
      if (this.pendingOutbound.length >= MAX_QUEUED_EVENTS) this.pendingOutbound.shift();
      this.pendingOutbound.push(wire);
    }
  }

  private flushPending(relay: RelayState) {
    if (this.pendingOutbound.length === 0 || relay.socket?.readyState !== WS_OPEN) return;
    const queued = this.pendingOutbound.splice(0);
    for (const wire of queued) {
      try {
        relay.socket.send(wire);
      } catch {
        // Best-effort flush.
      }
    }
  }

  private scheduleReconnect(relay: RelayState) {
    if (this.closed || relay.retired || relay.reconnectTimer !== null) return;
    const delay = relay.reconnectMs;
    relay.reconnectMs = Math.min(relay.reconnectMs * 2, MAX_RECONNECT_MS);
    relay.reconnectTimer = globalThis.setTimeout(() => {
      relay.reconnectTimer = null;
      this.connectRelay(relay);
    }, delay);
  }

  private async handleIncomingEvent(event: { id: string; content: string }) {
    if (this.closed || this.seenIds.has(event.id)) return;
    this.seenIds.add(event.id);
    const frame = await decryptFrame(this.roomCrypto, event.content);
    if (!frame || this.isClosed()) return;
    const assembled = this.assembler.push(frame);
    if (!assembled) return;
    if (this.onUpdateHandler) this.onUpdateHandler(assembled.guid, assembled.update);
    else this.earlyInbound.push(assembled);
  }

  private handleRelayMessage(relay: RelayState, raw: unknown) {
    if (this.closed) return;
    const parsed = parseRelayMessage(raw);
    if (!parsed) return;
    const [msgType, first, second, third] = parsed;

    if (msgType === "EVENT" && first === this.subId) {
      if (isMatchingEvent(second, this.roomCrypto.roomTag)) {
        const task = this.handleIncomingEvent(second);
        this.inFlight.add(task);
        void task.finally(() => {
          this.inFlight.delete(task);
        });
      }
      return;
    }
    if (msgType === "EOSE" && first === this.subId) {
      this.finishReady();
      return;
    }
    if (msgType === "OK" && second === false && isString(third)) {
      handleRejection(relay, third, false);
      return;
    }
    if (msgType === "CLOSED" && isString(second)) {
      handleRejection(relay, second, true);
    }
  }

  private connectRelay(relay: RelayState) {
    if (this.closed || relay.retired) return;
    let socket: RelaySocket;
    try {
      socket = this.createSocket(relay.url);
    } catch {
      this.scheduleReconnect(relay);
      return;
    }
    relay.socket = socket;

    socket.addEventListener("open", () => {
      if (this.closed || relay.retired || relay.socket !== socket) return;
      relay.reconnectMs = this.initialReconnectMs;
      const req = JSON.stringify([
        "REQ",
        this.subId,
        { kinds: [NOSTR_EVENT_KIND], "#x": [this.roomCrypto.roomTag], limit: MAX_QUERY_LIMIT },
      ]);
      try {
        socket.send(req);
      } catch {
        return;
      }
      this.flushPending(relay);
    });

    socket.addEventListener("message", (event) => {
      this.handleRelayMessage(relay, event.data);
    });

    socket.addEventListener("close", () => {
      if (relay.socket === socket) relay.socket = null;
      this.scheduleReconnect(relay);
    });

    socket.addEventListener("error", () => {
      // Wait for the matching `close` event to schedule reconnect.
    });
  }
}

export default async function openNostrMailbox(
  roomId: string,
  roomKey: string,
  options: NostrMailboxOptions = {},
): Promise<Mailbox> {
  const roomCrypto = await deriveRoomCrypto(roomId, roomKey);
  const relayPool = options.relays ?? defaultRelayUrls;
  const redundancy = options.redundancy ?? DEFAULT_REDUNDANCY;
  const urls = selectRelays(roomCrypto.roomTag, relayPool, redundancy);
  return new NostrMailboxClient(roomCrypto, urls, options);
}
