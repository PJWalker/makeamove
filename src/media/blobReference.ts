import { arrayOf, isNumber, isString, objectOf, optional } from "../lib/guards";
import type { Guard } from "../lib/guards";
import { levelGrid, TILE_SIZE, topLevel } from "./tiles";

/**
 * An image in the blob store; the CRDT holds only this reference. A big one
 * is stored shrunk (`hash`, at most WHOLE_IMAGE_SIZE px) and also as `tiles`,
 * a pyramid the scene draws it from at its full `width` × `height`.
 */
export interface BlobReference {
  hash: string;
  mime: string;
  width: number;
  height: number;
  tiles?: TileSet;
}

/** A tile pyramid (tiles.ts): each level's tiles' hashes, row by row, from full size up. */
export interface TileSet {
  levels: string[][];
}

const isWholePx = (v: unknown): v is number => isNumber(v) && Number.isInteger(v) && v > 0;

const isReferenceShape = objectOf({
  hash: isString,
  mime: isString,
  width: isWholePx,
  height: isWholePx,
  tiles: optional(objectOf({ levels: arrayOf(arrayOf(isString)) })),
});

/**
 * A stored image reference, read from the CRDT. Its tiles, if any, must
 * fit its size: a level for each halving up to one tile, each with a hash
 * for every tile, or the scene couldn't draw from them.
 */
export const isBlobReference: Guard<BlobReference> = (v): v is BlobReference => {
  if (!isReferenceShape(v)) return false;
  const { width, height, tiles } = v;
  if (!tiles) return true;
  return (
    tiles.levels.length === topLevel(Math.max(width, height), TILE_SIZE) + 1 &&
    tiles.levels.every((hashes, level) => {
      const { cols, rows } = levelGrid(width, height, level);
      return hashes.length === cols * rows;
    })
  );
};
