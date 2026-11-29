import { getBlob, putBlob } from "../platform/blobs";
import sha256 from "../lib/hash";
import { workerClient } from "../lib/workerRpc";
import type { BlobReference } from "./blobReference";
import type { Greyscale } from "./greyscale";
import type { ImageGrid } from "./gridDetect";
import type { ImageWorkerResult, ImageWorkerTask } from "./imageWorkerProtocol";

export type { BlobReference, TileSet } from "./blobReference";

/** What an entity (a character, an item, a move) is pictured as: an image, or a built-in icon. */
export type EntityGraphic =
  | { kind: "icon"; name: string }
  | { kind: "image"; image: BlobReference };

/** The entity a token's graphic comes from. */
export interface EntityGraphicReference {
  kind: string;
  id: string;
}

export type EntityGraphicRef = EntityGraphicReference;

const runImageTask = workerClient<ImageWorkerTask, ImageWorkerResult>(
  () => new Worker(new URL("images.worker.ts", import.meta.url), { type: "module" }),
  "Image worker",
  // A decoded image nobody wants any more still holds GPU memory.
  (result) => {
    if (result.type === "decode") result.bitmap.close();
  },
);

/**
 * Import an image file: decode it, re-encode it as WebP (and a big one as
 * tiles too) and store it by hash. Only the returned reference goes into
 * the CRDT.
 */
export async function importImage(file: Blob): Promise<BlobReference> {
  const { blob, width, height, colour, tiles } = await runImageTask({
    type: "import",
    blob: file,
  });
  const hash = await putBlob(blob);
  colours.set(hash, colour);
  const reference = { hash, mime: blob.type, width, height };
  if (!tiles) return reference;
  // Matching tiles (plain floor, say) are the same blob: store each once, as two writes at once would fight over it.
  const levels = await Promise.all(
    tiles.map((level) => Promise.all(level.map(async (tile) => sha256(await tile.arrayBuffer())))),
  );
  const unique = new Map<string, Blob>();
  for (const [index, level] of levels.entries())
    for (const [at, tileHash] of level.entries()) unique.set(tileHash, tiles[index]![at]!);
  await Promise.all([...unique.values()].map((tile) => putBlob(tile)));
  return { ...reference, tiles: { levels } };
}

/** Decode a stored image without keeping it, such as a map tile; null if neither this device nor a peer has it. */
export async function decodeImage(
  hash: string,
  peers?: PeerBlobs | null,
): Promise<ImageBitmap | null> {
  const blob = await loadBlob(hash, peers);
  if (!blob) return null;
  const { bitmap } = await runImageTask({ type: "decode", blob });
  return bitmap;
}

/**
 * The square grid drawn on an image, if it has one: its spacing and where
 * two of its lines cross, in the image's own px.
 */
export async function squareGridOf(image: Blob): Promise<ImageGrid | null> {
  const { grid } = await runImageTask({ type: "squareGrid", blob: image });
  return grid;
}

/** An image's brightness, shrunk so its longer side is at most `maxSide` px, read in the image worker. */
export async function greyscaleOf(image: Blob, maxSide: number): Promise<Greyscale> {
  const { image: grey } = await runImageTask({ type: "greyscale", blob: image, maxSide });
  return grey;
}

/** Where a campaign gets images this device lacks: from other players, while connected. */
export class PeerBlobs {
  #fetch: ((hash: string) => Promise<Blob | null>) | null = null;
  readonly #listeners = new Set<() => void>();

  /** Set (or clear) how to reach peers; their arrival tells listeners to retry missing images. */
  connect(fetch: ((hash: string) => Promise<Blob | null>) | null) {
    this.#fetch = fetch;
    if (fetch) for (const listener of this.#listeners) listener();
  }

  fetch(hash: string): Promise<Blob | null> {
    return this.#fetch?.(hash) ?? Promise.resolve(null);
  }

  /** Be told when peers become available to fetch from, so missing images can retry. */
  onAvailable(function_: () => void): () => void {
    this.#listeners.add(function_);
    return () => void this.#listeners.delete(function_);
  }
}

/** A stored image's bytes, from this device or else from `peers`; null if neither has it. */
export async function loadBlob(hash: string, peers?: PeerBlobs | null): Promise<Blob | null> {
  return (await getBlob(hash)) ?? (await peers?.fetch(hash)) ?? null;
}

const bitmaps = new Map<string, Promise<ImageBitmap | null>>();

/** Decode a stored image once and share it; null if this device lacks it. */
export function loadBitmap(hash: string, peers?: PeerBlobs | null): Promise<ImageBitmap | null> {
  let p = bitmaps.get(hash);
  if (!p) {
    p = loadBlob(hash, peers).then(async (blob) =>
      blob ? (await runImageTask({ type: "decode", blob })).bitmap : null,
    );
    bitmaps.set(hash, p);
    // A miss isn't final: a peer may have it later.
    void p.then((b) => b || bitmaps.delete(hash));
  }
  return p;
}

/**
 * Drop every decoded image. Destroying a texture closes its bitmap, so the
 * renderer calls this when it frees its textures.
 */
export function forgetBitmaps() {
  bitmaps.clear();
}

const colours = new Map<string, string>();

/** Dominant colour of a stored image, sampled from a 64 × 64 thumbnail. */
export async function imageColour(hash: string, peers?: PeerBlobs | null): Promise<string | null> {
  const known = colours.get(hash);
  if (known) return known;
  const blob = await loadBlob(hash, peers);
  if (!blob) return null;
  const { colour } = await runImageTask({ type: "colour", blob });
  colours.set(hash, colour);
  return colour;
}
