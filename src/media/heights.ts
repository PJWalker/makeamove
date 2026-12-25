import { putBlob } from "../platform/blobs";
import type { BlobReference, PeerBlobs } from "./images";
import { greyscaleOf, loadBlob } from "./images";

/*
 * Height maps, stored as greyscale images in the blob store like any other:
 * black is the ground, white a map's highest. Lossless, so a height map
 * comes back just as it was painted.
 */

/** How high each part of a map is, 0 (the ground) to 255, row by row. */
export interface HeightField {
  width: number;
  height: number;
  data: Uint8Array;
}

const CHANNELS = 4;
const BYTE = 255;

/** Height maps this device has read or made, by hash: they never change, so are never read twice. */
const known = new Map<string, HeightField>();
/** How many to keep: enough for a scene's maps and a run of undoing. */
const KEPT = 24;

function remember(hash: string, field: HeightField) {
  known.delete(hash);
  known.set(hash, field);
  for (const oldest of known.keys()) {
    if (known.size <= KEPT) break;
    known.delete(oldest);
  }
}

/** A height map already read or made here, or null. */
export const knownHeights = (hash: string): HeightField | null => known.get(hash) ?? null;

/** Heights as pixels: opaque greys. */
export function heightPixels({ data }: HeightField): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(data.length * CHANNELS);
  for (let index = 0; index < data.length; index++)
    pixels.fill(data[index]!, index * CHANNELS, index * CHANNELS + CHANNELS - 1);
  for (let at = CHANNELS - 1; at < pixels.length; at += CHANNELS) pixels[at] = BYTE;
  return pixels;
}

/** Store a height map; only the reference returned goes into the scene. */
export async function storeHeights(field: HeightField): Promise<BlobReference> {
  const { width, height } = field;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create height map canvas");
  context.putImageData(new ImageData(heightPixels(field), width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const hash = await putBlob(blob);
  remember(hash, field);
  return { hash, mime: blob.type, width, height };
}

/** Read a stored height map; null if neither this device nor a peer has it. */
export async function loadHeights(
  { hash, width, height }: BlobReference,
  peers: PeerBlobs | null,
): Promise<HeightField | null> {
  const ready = knownHeights(hash);
  if (ready) return ready;
  const blob = await loadBlob(hash, peers);
  if (!blob) return null;
  const grey = await greyscaleOf(blob, Math.max(width, height));
  const field = {
    width: grey.width,
    height: grey.height,
    data: Uint8Array.from(grey.data, (v) => Math.round(v * BYTE)),
  };
  remember(hash, field);
  return field;
}
