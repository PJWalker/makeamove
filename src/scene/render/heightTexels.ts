import type { HeightField } from "../../media/heights";
import spread from "../tallest";

/** How many samples off, each way, the tallest ground given for a sample takes in. */
export const NEARBY = 8;
/** Spreads that take in everything between, one after another: 1 off, then 4, then 8. */
const SPREADS = [1, NEARBY / 2 - 1, NEARBY / 2];

/**
 * Numbers to a texel: the height there, the tallest nearby, and two unused.
 * WebGL takes rows in fours, and Pixi multiplies the rest by the last.
 */
export const TEXEL = 4;

/** Fully opaque. */
const SOLID = 255;

/**
 * A height map for the shaders: each sample's height, and the tallest within
 * NEARBY of it, so they can pass over what's nowhere near tall enough. Rows
 * run on into each other, so near the map's sides that may be taller than it
 * need be, which only costs a closer look.
 */
export function heightTexels({ data, width }: HeightField): Uint8Array<ArrayBuffer> {
  let tallest = [...data];
  for (const step of SPREADS) tallest = spread(spread(tallest, step), step * width);
  const texels = new Uint8Array(data.length * TEXEL).fill(SOLID);
  for (const [index, height] of data.entries()) {
    texels[index * TEXEL] = height;
    texels[index * TEXEL + 1] = tallest[index]!;
  }
  return texels;
}

/** How many heights a shader passes over at once, where nothing nearby is that tall. */
export const STRIDE = 8;
/** How far across the height map, in samples, it can do that: what's nearby, less the samples blended at either end. */
export const CLEAR_WITHIN = NEARBY - 2;
/** Room for how roughly a GPU blends samples, as a share of the highest: a step of a height map. */
export const ROUGHLY = 0.004;
