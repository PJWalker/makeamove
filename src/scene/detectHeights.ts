import type { HeightField } from "../media/heights";
import type { Greyscale } from "../media/greyscale";
import { wallMask } from "./detectWalls";
import type { DetectSettings, Size } from "./detectWalls";
import { HIGHEST } from "./relief";

/*
 * Finding a map's heights in its image. The same split into dark and light
 * that finds its walls (detectWalls.ts) says which parts stand up from the
 * floor: walls, pillars and solid rock at the top, the rest on the ground,
 * with edges a sample or so wide between them.
 */

/** Which of a map's shades stand up from its floor. */
export type Raised = "dark" | "light";

/** Half the parts there are, of the shades and of the image's border. */
const HALF = 0.5;

/** How much of the samples `at` picks are dark. */
function darkShare(mask: Uint8Array, picked: Iterable<number>): number {
  let dark = 0;
  let count = 0;
  for (const index of picked) {
    dark += mask[index]!;
    count++;
  }
  return count === 0 ? 0 : dark / count;
}

/** The samples round an image's edge. */
function* border({ width, height }: Size): Generator<number> {
  for (let x = 0; x < width; x++) {
    yield x;
    yield (height - 1) * width + x;
  }
  for (let y = 1; y < height - 1; y++) {
    yield y * width;
    yield y * width + width - 1;
  }
}

/**
 * Which shades look raised. Walls and rock are nearly always the dark ones,
 * drawn round a paler floor; the exception is a mostly dark map, its floors
 * and all, with a pale border round it.
 */
export function guessRaised(mask: Uint8Array, size: Size): Raised {
  return darkShare(mask, border(size)) < HALF && darkShare(mask, mask.keys()) > HALF
    ? "light"
    : "dark";
}

/** Each sample as the mean of the 3 × 3 round it, so cliffs slope instead of stepping. */
function eased(mask: Uint8Array, { width, height }: Size): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          sum += mask[ny * width + nx]!;
          count++;
        }
      out[y * width + x] = Math.round((sum * HIGHEST) / count);
    }
  return out;
}

/** The heights a map's image shows; which shades are raised is guessed unless it's given. */
export function findHeights(
  shades: Greyscale,
  settings: DetectSettings,
  { samplesPerCell, chosen }: { samplesPerCell: number; chosen: Raised | null },
): { raised: Raised; field: HeightField } {
  const mask = wallMask(shades, settings, samplesPerCell);
  const raised = chosen ?? guessRaised(mask, shades);
  if (raised === "light") for (const [index, dark] of mask.entries()) mask[index] = 1 - dark;
  const { width, height } = shades;
  return { raised, field: { width, height, data: eased(mask, shades) } };
}
