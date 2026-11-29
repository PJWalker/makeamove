import { schnorr } from "@noble/secp256k1";
import { describe, expect, it } from "vite-plus/test";
import { MAX_CHUNK_BYTES, MAX_UPDATE_BYTES } from "../nostrChunk";
import {
  ChunkAssembler,
  EVENT_TTL_SECONDS,
  NOSTR_EVENT_KIND,
  createSignedEvent,
  decryptFrame,
  deriveRoomCrypto,
  encryptFrame,
  selectRelays,
  splitFrames,
  toHex,
} from "../nostrCrypto";

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

describe("nostrCrypto", () => {
  it("derives deterministic, isolated room tags and keys", async () => {
    const a1 = await deriveRoomCrypto("camp1", "secret-key-123456");
    const a2 = await deriveRoomCrypto("camp1", "secret-key-123456");
    const otherKey = await deriveRoomCrypto("camp1", "other-key-999999");
    const otherRoom = await deriveRoomCrypto("camp2", "secret-key-123456");

    expect(a1.roomTag).toBe(a2.roomTag);
    expect(a1.roomTag).toMatch(/^[\da-f]{64}$/);
    expect(a1.roomTag).not.toBe(otherKey.roomTag);
    expect(a1.roomTag).not.toBe(otherRoom.roomTag);
  });

  it("round-trips encrypted frames and rejects wrong keys or tampering", async () => {
    const roomA = await deriveRoomCrypto("camp1", "secret-key-123456");
    const roomB = await deriveRoomCrypto("camp1", "different-key-789");
    const payload = new Uint8Array([1, 2, 3, 4, 5, 250, 255]);
    const [frame] = splitFrames("camp1", payload, "batch-1");
    expect(frame).toBeDefined();

    const cipher = await encryptFrame(roomA, frame!);
    const decoded = await decryptFrame(roomA, cipher);
    expect(decoded).toEqual(frame);

    // Wrong key cannot decrypt.
    expect(await decryptFrame(roomB, cipher)).toBeNull();
    // Tampered base64/ciphertext fails authentication.
    const flipped = cipher.slice(0, -2) + (cipher.endsWith("AA") ? "BB" : "AA");
    expect(await decryptFrame(roomA, flipped)).toBeNull();
    expect(await decryptFrame(roomA, "not-valid-base64!!!")).toBeNull();
  });

  it("splits and reassembles multi-chunk payloads out of order", () => {
    const size = MAX_CHUNK_BYTES * 2 + 123;
    const payload = new Uint8Array(size);
    for (let i = 0; i < size; i++) payload[i] = i & 0xff;

    const frames = splitFrames("camp1/scene-1", payload, "batch-multi");
    expect(frames).toHaveLength(3);

    const assembler = new ChunkAssembler();
    // Deliver out of order, with a duplicate chunk.
    expect(assembler.push(frames[2]!)).toBeNull();
    expect(assembler.push(frames[0]!)).toBeNull();
    expect(assembler.push(frames[0]!)).toBeNull();
    const assembled = assembler.push(frames[1]!);
    expect(assembled).not.toBeNull();
    expect(assembled!.guid).toBe("camp1/scene-1");
    expect(assembled!.update).toEqual(payload);
  });

  it("skips updates larger than MAX_UPDATE_BYTES", () => {
    const huge = new Uint8Array(MAX_UPDATE_BYTES + 1);
    expect(splitFrames("camp1", huge, "batch-huge")).toEqual([]);
  });

  it("signs valid NIP-01 regular events with NIP-40 expiration", async () => {
    const { secretKey, publicKey } = schnorr.keygen();
    const pubkeyHex = toHex(publicKey);
    const now = 1_750_000_000;
    const event = await createSignedEvent({
      roomTag: "deadbeef",
      content: "ciphertext",
      secretKey,
      pubkeyHex,
      nowSeconds: now,
    });

    expect(event.kind).toBe(NOSTR_EVENT_KIND);
    expect(event.created_at).toBe(now);
    expect(event.tags).toEqual([
      ["x", "deadbeef"],
      ["expiration", String(now + EVENT_TTL_SECONDS)],
    ]);
    const verified = await schnorr.verifyAsync(
      hexToBytes(event.sig),
      hexToBytes(event.id),
      publicKey,
    );
    expect(verified).toBe(true);
  });

  it("picks relays deterministically for a room tag", () => {
    const pool = Array.from({ length: 20 }, (_, i) => `wss://relay-${String(i)}.example`);
    const first = selectRelays("abc123", pool, 5);
    const second = selectRelays("abc123", pool, 5);
    expect(first).toEqual(second);
    expect(first).toHaveLength(5);
    expect(new Set(first).size).toBe(5);
  });
});
