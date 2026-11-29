import { schnorr } from "@noble/secp256k1";
import { createDecoder, readVarString, readVarUint, readVarUint8Array } from "lib0/decoding";
import {
  createEncoder,
  toUint8Array,
  writeVarString,
  writeVarUint,
  writeVarUint8Array,
} from "lib0/encoding";
import {
  MAX_CHUNKS,
  MAX_CHUNK_BYTES,
  MAX_UPDATE_BYTES,
  chunkCount,
  chunkEnd,
  chunkStart,
  isValidChunkMeta,
} from "./nostrChunk";

/*
 * Room-key encryption, chunk framing, and NIP-01/NIP-40 event signing for the
 * Nostr store-and-forward mailbox. Relays see only an opaque room tag and
 * AES-256-GCM ciphertext; document guids and Yjs updates stay inside the
 * encrypted envelope.
 */

/** NIP-01 regular stored event kind (1000–9999) dedicated to Make a Move deltas. */
export const NOSTR_EVENT_KIND = 4217;

const SECONDS_PER_DAY = 86_400;
const TTL_DAYS = 30;
/** NIP-40 expiration window: relays that honour it prune deltas after 30 days. */
export const EVENT_TTL_SECONDS = TTL_DAYS * SECONDS_PER_DAY;

const FRAME_VERSION = 1;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const MIN_CIPHERTEXT_BYTES = IV_BYTES + GCM_TAG_BYTES;
const MAX_PENDING_BATCHES = 64;
const HEX_RADIX = 16;
const BASE64_STRIDE = 0x80_00;
const MS_PER_SECOND = 1000;
const FNV_OFFSET = 2_166_136_261;
const FNV_PRIME = 16_777_619;
const RELAY_STRIDE = 7;

const encoder = new TextEncoder();

export interface RoomCrypto {
  /** Opaque hex tag derived from roomId + roomKey, indexed as `["x", roomTag]`. */
  readonly roomTag: string;
  readonly aesKey: CryptoKey;
  readonly aad: Uint8Array<ArrayBuffer>;
}

export interface Frame {
  readonly batchId: string;
  readonly index: number;
  readonly count: number;
  readonly guid: string;
  readonly data: Uint8Array;
}

export interface NostrEvent {
  readonly id: string;
  readonly pubkey: string;
  readonly created_at: number;
  readonly kind: number;
  readonly tags: string[][];
  readonly content: string;
  readonly sig: string;
}

export interface SignEventParams {
  readonly roomTag: string;
  readonly content: string;
  readonly secretKey: Uint8Array;
  readonly pubkeyHex: string;
  readonly nowSeconds?: number;
}

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(HEX_RADIX).padStart(2, "0");
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += BASE64_STRIDE) {
    binary += String.fromCodePoint(...bytes.subarray(i, i + BASE64_STRIDE));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(text);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) out[i] = binary.codePointAt(i) ?? 0;
    return out;
  } catch {
    return null;
  }
}

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = encoder.encode(text);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

/** Derive the opaque relay tag and AES-256-GCM key for a room. */
export async function deriveRoomCrypto(roomId: string, roomKey: string): Promise<RoomCrypto> {
  const [tagHash, keyHash] = await Promise.all([
    sha256(`makeamove:nostr:tag:v1\0${roomId}\0${roomKey}`),
    sha256(`makeamove:nostr:key:v1\0${roomId}\0${roomKey}`),
  ]);
  const roomTag = toHex(tagHash);
  const aesKey = await crypto.subtle.importKey("raw", keyHash, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  const rawAad = encoder.encode(roomTag);
  const aad = new Uint8Array(new ArrayBuffer(rawAad.byteLength));
  aad.set(rawAad);
  return { roomTag, aesKey, aad };
}

/**
 * Slice a Yjs update into relay-sized frames. Returns an empty array when the
 * update exceeds `MAX_UPDATE_BYTES` so oversized payloads are skipped cleanly.
 */
export function splitFrames(guid: string, update: Uint8Array, batchId: string): Frame[] {
  const count = chunkCount(update.byteLength, MAX_CHUNK_BYTES, MAX_UPDATE_BYTES);
  if (count === 0) return [];
  const frames: Frame[] = [];
  for (let index = 0; index < count; index++) {
    const start = chunkStart(index, MAX_CHUNK_BYTES);
    const end = chunkEnd(index, update.byteLength, MAX_CHUNK_BYTES);
    frames.push({ batchId, index, count, guid, data: update.subarray(start, end) });
  }
  return frames;
}

/** Encrypt a frame into a base64 AES-256-GCM payload bound to `roomCrypto.roomTag`. */
export async function encryptFrame(roomCrypto: RoomCrypto, frame: Frame): Promise<string> {
  const enc = createEncoder();
  writeVarUint(enc, FRAME_VERSION);
  writeVarString(enc, frame.batchId);
  writeVarUint(enc, frame.index);
  writeVarUint(enc, frame.count);
  writeVarString(enc, frame.guid);
  writeVarUint8Array(enc, frame.data);
  const plain = toUint8Array(enc);
  const plainBuf = new Uint8Array(new ArrayBuffer(plain.byteLength));
  plainBuf.set(plain);

  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  crypto.getRandomValues(iv);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: roomCrypto.aad },
      roomCrypto.aesKey,
      plainBuf,
    ),
  );
  const combined = new Uint8Array(IV_BYTES + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(cipher, IV_BYTES);
  return toBase64(combined);
}

/** Decrypt and validate a frame, returning `null` if malformed or unauthenticated. */
export async function decryptFrame(roomCrypto: RoomCrypto, content: string): Promise<Frame | null> {
  const raw = fromBase64(content);
  if (!raw || raw.byteLength < MIN_CIPHERTEXT_BYTES) return null;
  const iv = raw.subarray(0, IV_BYTES);
  const cipher = raw.subarray(IV_BYTES);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: roomCrypto.aad },
      roomCrypto.aesKey,
      cipher,
    );
  } catch {
    return null;
  }
  try {
    const dec = createDecoder(new Uint8Array(decrypted));
    const version = readVarUint(dec);
    if (version !== FRAME_VERSION) return null;
    const batchId = readVarString(dec);
    const index = readVarUint(dec);
    const count = readVarUint(dec);
    const guid = readVarString(dec);
    const data = readVarUint8Array(dec);
    if (!batchId || !guid || !isValidChunkMeta(index, count, MAX_CHUNKS)) return null;
    return { batchId, index, count, guid, data };
  } catch {
    return null;
  }
}

/** Reassembles multi-chunk updates as frames arrive from relays, in any order. */
export class ChunkAssembler {
  private readonly pending = new Map<
    string,
    { guid: string; count: number; parts: (Uint8Array | undefined)[]; received: number }
  >();

  push(frame: Frame): { guid: string; update: Uint8Array } | null {
    if (frame.count === 1) return { guid: frame.guid, update: frame.data };

    let batch = this.pending.get(frame.batchId);
    if (!batch) {
      if (this.pending.size >= MAX_PENDING_BATCHES) {
        const oldest = this.pending.keys().next().value;
        if (oldest !== undefined) this.pending.delete(oldest);
      }
      batch = {
        guid: frame.guid,
        count: frame.count,
        parts: Array.from<Uint8Array | undefined>({ length: frame.count }),
        received: 0,
      };
      this.pending.set(frame.batchId, batch);
    }
    if (batch.count !== frame.count || batch.guid !== frame.guid) return null;
    if (batch.parts[frame.index] === undefined) {
      batch.parts[frame.index] = frame.data;
      batch.received += 1;
    }
    if (batch.received < batch.count) return null;

    this.pending.delete(frame.batchId);
    let total = 0;
    for (const part of batch.parts) total += part!.byteLength;
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const part of batch.parts) {
      merged.set(part!, offset);
      offset += part!.byteLength;
    }
    return { guid: batch.guid, update: merged };
  }

  clear() {
    this.pending.clear();
  }
}

/** Sign a NIP-01 regular stored event carrying encrypted `content` for `roomTag`. */
export async function createSignedEvent({
  roomTag,
  content,
  secretKey,
  pubkeyHex,
  nowSeconds = Math.floor(Date.now() / MS_PER_SECOND),
}: SignEventParams): Promise<NostrEvent> {
  const tags: string[][] = [
    ["x", roomTag],
    ["expiration", String(nowSeconds + EVENT_TTL_SECONDS)],
  ];
  const serialized = JSON.stringify([0, pubkeyHex, nowSeconds, NOSTR_EVENT_KIND, tags, content]);
  const idBytes = await sha256(serialized);
  const sigBytes = await schnorr.signAsync(idBytes, secretKey);
  return {
    id: toHex(idBytes),
    pubkey: pubkeyHex,
    // eslint-disable-next-line camelcase -- NIP-01 wire field name is created_at
    created_at: nowSeconds,
    kind: NOSTR_EVENT_KIND,
    tags,
    content,
    sig: toHex(sigBytes),
  };
}

/**
 * Deterministically pick `count` relays from `relayUrls` for a given `roomTag`,
 * so every device in the same room connects to the same subset of relays.
 */
export function selectRelays(
  roomTag: string,
  relayUrls: readonly string[],
  count: number,
): string[] {
  if (relayUrls.length === 0 || count <= 0) return [];
  const target = Math.min(count, relayUrls.length);
  // FNV-1a 32-bit hash of roomTag for deterministic starting index and stride.
  let hash = FNV_OFFSET;
  for (let i = 0; i < roomTag.length; i++) {
    hash ^= roomTag.codePointAt(i) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  const picked: string[] = [];
  const used = new Set<number>();
  for (let i = 0; picked.length < target && i < relayUrls.length * 2; i++) {
    const idx = (hash + i * RELAY_STRIDE) % relayUrls.length;
    if (used.has(idx)) continue;
    used.add(idx);
    picked.push(relayUrls[idx]!);
  }
  return picked;
}
