import type { Greyscale } from "./greyscale";
import type { ImageGrid } from "./gridDetect";

/**
 * Longest side, in px, an image is stored whole at. One bigger (a big
 * battlemap) is stored as this, for tokens, notes and analysis, and also as
 * a pyramid of tiles (tiles.ts) that the scene draws it from at full size.
 */
export const WHOLE_IMAGE_SIZE = 4096;

/** Px an imported image may have at most, to keep decoding it within memory (2^28: 16384 × 16384). */
export const MAX_IMAGE_AREA = 268_435_456;

export type ImageWorkerTask =
  | { type: "colour"; blob: Blob }
  | { type: "decode"; blob: Blob }
  | { type: "greyscale"; blob: Blob; maxSide: number }
  | { type: "import"; blob: Blob }
  | { type: "squareGrid"; blob: Blob };

export type ImageWorkerResult =
  | {
      type: "import";
      blob: Blob;
      width: number;
      height: number;
      colour: string;
      /** Each level's tiles, row by row; none for an image stored whole. */
      tiles: Blob[][] | null;
    }
  | { type: "colour"; colour: string }
  | { type: "decode"; bitmap: ImageBitmap }
  | { type: "greyscale"; image: Greyscale }
  | { type: "squareGrid"; grid: ImageGrid | null };
