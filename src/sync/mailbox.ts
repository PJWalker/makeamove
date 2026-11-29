/**
 * An asynchronous store-and-forward channel for Yjs document updates (skipping
 * images and other blobs, which stay on the live peer blob channel). Backed by
 * encrypted Nostr events on public relays in the app, and by an in-memory store
 * in tests.
 */
export interface Mailbox {
  /** Publish a Yjs update for `guid` so peers can pick it up between sessions. */
  publish: (guid: string, update: Uint8Array) => Promise<void>;
  /** Called when a stored or newly published update arrives from another device. */
  onUpdate: ((guid: string, update: Uint8Array) => void) | null;
  /** Resolves once initial stored events have been fetched and delivered (or on timeout). */
  readonly whenReady?: Promise<unknown>;
  close: () => void;
}

/** Open the store-and-forward mailbox for `roomId`, encrypted under `roomKey`. */
export type OpenMailbox = (roomId: string, roomKey: string) => Promise<Mailbox>;
