import type { Greyscale } from "./greyscale";
import type { ImageGrid } from "./gridDetect";

/**
 * Longest side, in px, an imported image is stored at: WebP's limit. Maps
 * this big are drawn in tiles, so they keep their detail close up.
 */
export const MAX_IMAGE_SIZE = 16_383;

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
    }
  | { type: "colour"; colour: string }
  | { type: "decode"; bitmap: ImageBitmap }
  | { type: "greyscale"; image: Greyscale }
  | { type: "squareGrid"; grid: ImageGrid | null };
