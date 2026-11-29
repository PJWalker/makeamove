//@ backend dafny
/*
 * Chunk bounds for Nostr mailbox payloads. Relays cap event content around
 * 64 KB, so binary updates are sliced into 40 KB chunks (~55 KB base64) up to
 * a 512 KB total limit; anything larger is skipped rather than abused over
 * public relays.
 */

/** Maximum binary bytes per Nostr event frame (~55 KB once base64-encoded). */
export const MAX_CHUNK_BYTES = 40_960;

/** Maximum binary bytes for a single Yjs update published to relays. */
export const MAX_UPDATE_BYTES = 524_288;

/** Maximum chunks in a valid update (`ceil(MAX_UPDATE_BYTES / MAX_CHUNK_BYTES)`). */
export const MAX_CHUNKS = 13;

/**
 * How many chunks a payload of `totalBytes` splits into, or `0` when it exceeds
 * `maxTotalBytes` and should be skipped.
 */
export function chunkCount(
  totalBytes: number,
  maxChunkBytes: number,
  maxTotalBytes: number,
): number {
  //@ verify
  //@ requires 0 <= totalBytes && maxChunkBytes > 0 && maxTotalBytes >= 0
  //@ ensures totalBytes > maxTotalBytes ==> \result == 0
  //@ ensures totalBytes <= maxTotalBytes ==> \result >= 1
  //@ ensures totalBytes == 0 && totalBytes <= maxTotalBytes ==> \result == 1
  //@ ensures totalBytes > 0 && totalBytes <= maxTotalBytes ==> (\result - 1) * maxChunkBytes < totalBytes && totalBytes <= \result * maxChunkBytes
  if (totalBytes > maxTotalBytes) return 0;
  if (totalBytes === 0) return 1;
  return Math.floor((totalBytes + maxChunkBytes - 1) / maxChunkBytes);
}

/** Inclusive byte offset where chunk `index` begins. */
export function chunkStart(index: number, maxChunkBytes: number): number {
  //@ verify
  //@ requires 0 <= index && maxChunkBytes > 0
  //@ ensures \result >= 0 && \result == index * maxChunkBytes
  return index * maxChunkBytes;
}

/** Exclusive byte offset where chunk `index` ends, clamped to `totalBytes`. */
export function chunkEnd(index: number, totalBytes: number, maxChunkBytes: number): number {
  //@ verify
  //@ requires 0 <= index && 0 <= totalBytes && maxChunkBytes > 0
  //@ requires index * maxChunkBytes <= totalBytes
  //@ ensures index * maxChunkBytes <= \result && \result <= totalBytes
  //@ ensures \result - index * maxChunkBytes <= maxChunkBytes
  const next = (index + 1) * maxChunkBytes;
  return Math.min(totalBytes, next);
}

/** Whether incoming chunk metadata from an untrusted relay is within bounds. */
export function isValidChunkMeta(index: number, count: number, maxChunks: number): boolean {
  //@ verify
  //@ requires maxChunks >= 1
  //@ ensures \result <==> (1 <= count && count <= maxChunks && 0 <= index && index < count)
  return count >= 1 && count <= maxChunks && index >= 0 && index < count;
}
