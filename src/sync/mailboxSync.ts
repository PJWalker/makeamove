import { Doc, applyUpdate, encodeStateAsUpdate, encodeStateVector, mergeUpdates } from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import type { Mailbox } from "./mailbox";

/*
 * Bridges a campaign's (or vault's) Yjs documents with an asynchronous
 * store-and-forward Mailbox:
 *
 * - Incoming updates for an already-loaded document are applied immediately
 *   with the session's `remoteOrigin`, so they never echo back to peers or to
 *   relays.
 * - Incoming updates for a subdocument that isn't open yet (eg a scene or note
 *   edited between sessions) are buffered in memory and applied the moment
 *   that subdocument is attached.
 * - Once initial stored events have arrived (`whenReady`), any local state the
 *   relays lack (eg initial campaign creation or offline edits made before
 *   connecting) is published as a single minimal diff per loaded document.
 * - A subdocument opened after that (eg a scene edited offline while another
 *   was open) gets the same once its stored state has loaded, measured against
 *   what the relays were last known to have.
 * - Subsequent local updates are debounced and merged per document before
 *   publishing, and flushed immediately when the tab hides or the session
 *   closes, so keystrokes don't spam relays while edits still land on exit.
 */

const DEFAULT_DEBOUNCE_MS = 1500;
const DEFAULT_MAX_WAIT_MS = 8000;
/** An empty Yjs update is 2 bytes (`[0, 0]`). */
const EMPTY_UPDATE_BYTES = 2;

export interface MailboxSyncOptions {
  debounceMs?: number;
  maxWaitMs?: number;
}

function stateVectorOf(updates: readonly Uint8Array[]): Uint8Array | undefined {
  if (updates.length === 0) return undefined;
  const temp = new Doc();
  for (const update of updates) applyUpdate(temp, update);
  const sv = encodeStateVector(temp);
  temp.destroy();
  return sv;
}

export default class MailboxSync {
  private readonly mailbox: Mailbox;
  private readonly remoteOrigin: symbol;
  private readonly docs = new Map<string, Doc>();
  /** Updates from the mailbox for subdocuments not yet loaded on this device. */
  private readonly buffered = new Map<string, Uint8Array[]>();
  /** Updates seen from the mailbox before `whenReady`, to avoid re-publishing them. */
  private readonly initialSeen = new Map<string, Uint8Array[]>();
  /** The state the relays have of each document closed since the last reconcile, as a state vector. */
  private readonly relayed = new Map<string, Uint8Array>();
  /** Open documents whose stored state hasn't been checked against the relays yet, with the state those have. */
  private readonly unchecked = new Map<string, Uint8Array | undefined>();
  /** Local updates waiting for the debounce window before publishing. */
  private readonly pending = new Map<string, Uint8Array[]>();
  private debounceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private maxWaitTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly removeLifecycleListeners: (() => void) | null;
  private reconciled = false;
  private destroyed = false;

  constructor(mailbox: Mailbox, remoteOrigin: symbol, options: MailboxSyncOptions = {}) {
    this.mailbox = mailbox;
    this.remoteOrigin = remoteOrigin;
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;

    mailbox.onUpdate = (guid, update) => {
      if (this.destroyed) return;
      if (!this.reconciled) {
        const seen = this.initialSeen.get(guid);
        if (seen) seen.push(update);
        else this.initialSeen.set(guid, [update]);
      }
      const doc = this.docs.get(guid);
      if (doc) {
        applyUpdate(doc, update, this.remoteOrigin);
      } else {
        const list = this.buffered.get(guid);
        if (list) list.push(update);
        else this.buffered.set(guid, [update]);
      }
    };

    if (mailbox.whenReady) {
      void mailbox.whenReady.then(() => {
        this.reconcile();
      });
    } else {
      this.reconciled = true;
    }

    if (typeof globalThis.addEventListener === "function") {
      const onPageHide = () => {
        this.flush();
      };
      const onVisibilityChange = () => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
          this.flush();
        }
      };
      globalThis.addEventListener("pagehide", onPageHide);
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibilityChange);
      }
      this.removeLifecycleListeners = () => {
        globalThis.removeEventListener("pagehide", onPageHide);
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVisibilityChange);
        }
      };
    } else {
      this.removeLifecycleListeners = null;
    }
  }

  /** Publish any local state missing from the relays' initial snapshot. */
  private reconcile() {
    if (this.destroyed || this.reconciled) return;
    this.reconciled = true;
    for (const [guid, doc] of this.docs) {
      const relaySv = stateVectorOf(this.initialSeen.get(guid) ?? []);
      if (this.publishMissing(doc, relaySv)) this.pending.delete(guid);
      this.unchecked.set(guid, relaySv);
    }
    this.initialSeen.clear();
  }

  /** Publish what `doc` has beyond the state the relays have; whether there was anything. */
  private publishMissing(doc: Doc, relaySv: Uint8Array | undefined): boolean {
    const diff = encodeStateAsUpdate(doc, relaySv);
    if (diff.byteLength <= EMPTY_UPDATE_BYTES) return false;
    void this.mailbox.publish(doc.guid, diff).catch(() => undefined);
    return true;
  }

  /** Register a loaded document and apply any mailbox updates buffered for it. */
  attach(doc: Doc) {
    this.docs.set(doc.guid, doc);
    const waiting = this.buffered.get(doc.guid);
    if (this.reconciled)
      this.unchecked.set(doc.guid, this.relayed.get(doc.guid) ?? stateVectorOf(waiting ?? []));
    if (!waiting) return;
    this.buffered.delete(doc.guid);
    for (const update of waiting) applyUpdate(doc, update, this.remoteOrigin);
  }

  detach(guid: string) {
    const doc = this.docs.get(guid);
    this.docs.delete(guid);
    if (!doc || !this.reconciled) return;
    this.flush();
    this.relayed.set(guid, encodeStateVector(doc));
    this.unchecked.delete(guid);
  }

  /** A document's stored state has loaded: publish what the relays lack of it. */
  private loaded(guid: string) {
    const doc = this.docs.get(guid);
    if (!doc || !this.unchecked.has(guid)) return;
    this.publishMissing(doc, this.unchecked.get(guid));
    this.unchecked.delete(guid);
  }

  /** Queue a local Yjs update for debounced publishing (ignores remote & IndexedDB loads). */
  record(guid: string, update: Uint8Array, origin: unknown) {
    if (this.destroyed) return;
    if (origin === this.remoteOrigin) return;
    if (origin instanceof IndexeddbPersistence) {
      this.loaded(guid);
      return;
    }
    const list = this.pending.get(guid);
    if (list) list.push(update);
    else this.pending.set(guid, [update]);

    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = globalThis.setTimeout(() => {
      this.flush();
    }, this.debounceMs);
    this.maxWaitTimer ??= globalThis.setTimeout(() => {
      this.flush();
    }, this.maxWaitMs);
  }

  /** Immediately merge and publish every queued local update. */
  flush() {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.maxWaitTimer !== null) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = null;
    }
    if (this.pending.size === 0) return;
    const entries = [...this.pending.entries()];
    this.pending.clear();
    for (const [guid, updates] of entries) {
      const merged = updates.length === 1 ? updates[0]! : mergeUpdates(updates);
      void this.mailbox.publish(guid, merged).catch(() => undefined);
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.flush();
    this.destroyed = true;
    this.removeLifecycleListeners?.();
    this.docs.clear();
    this.buffered.clear();
    this.initialSeen.clear();
    this.relayed.clear();
    this.unchecked.clear();
    this.mailbox.onUpdate = null;
    this.mailbox.close();
  }
}
