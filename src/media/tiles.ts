/*
 * The tile pyramid a map image is drawn from. Level 0 cuts the image into
 * tiles of TILE_SIZE px; each level up halves the resolution, so its tiles
 * cover twice as much of the image (their `span`, in image px) at the same
 * texture size, until one tile covers the whole image (the top level).
 * Everything here is in whole image pixels, along one axis: a tile's
 * column and row are worked out the same way.
 */

/** Texture px across a tile, at every level. */
export const TILE_SIZE = 1024;

/**
 * Px of the neighbouring tiles kept round each tile's texture, at its level,
 * so filtering at its edges blends into them rather than leaving a seam.
 */
export const TILE_GUTTER = 2;

/** A run of whole pixels. */
export interface Span {
  start: number;
  length: number;
}

/** Tiles `first` up to (not including) `end`. */
export interface TileRange {
  first: number;
  end: number;
}

/**
 * How many tiles of `span` px it takes to cover `size` px. The proofs below
 * are stated in terms of it.
 * @public
 */
export function tileCount(size: number, span: number): number {
  //@ verify
  //@ type size nat
  //@ type span nat
  //@ requires size > 0 && span > 0
  //@ ensures \result >= 1
  //@ ensures (\result - 1) * span < size && size <= \result * span
  return Math.floor((size + span - 1) / span);
}

/**
 * The image px tile `index` covers. Tiles meet edge to edge, each a whole
 * span except the last, which stops at the image's edge.
 */
export function tileSpan(index: number, size: number, span: number): Span {
  //@ verify
  //@ type index nat
  //@ type size nat
  //@ type span nat
  //@ requires size > 0 && span > 0 && index < tileCount(size, span)
  //@ ensures \result.start === index * span
  //@ ensures \result.length > 0 && \result.length <= span
  //@ ensures \result.start + \result.length <= size
  //@ ensures index + 1 < tileCount(size, span) ==> \result.start + \result.length === (index + 1) * span
  //@ ensures index + 1 === tileCount(size, span) ==> \result.start + \result.length === size
  const start = index * span;
  return { start, length: Math.min(span, size - start) };
}

/**
 * The tiles that meet the image px from `lo` up to `hi`: exactly those that
 * overlap it (tile i covers from i × span to the next tile, or the image's
 * edge), and none when it misses the image.
 */
export function tilesMeeting(lo: number, hi: number, size: number, span: number): TileRange {
  //@ verify
  //@ type size nat
  //@ type span nat
  //@ requires size > 0 && span > 0
  //@ ensures 0 <= \result.first && \result.first <= \result.end && \result.end <= tileCount(size, span)
  //@ ensures forall(i: nat, \result.first <= i && i < \result.end ==> i * span < hi && lo < i * span + span && lo < size && i * span < size)
  //@ ensures forall(i: nat, lo < hi && i < tileCount(size, span) && i * span < hi && lo < i * span + span && lo < size ==> \result.first <= i && i < \result.end)
  const from = Math.max(lo, 0);
  const to = Math.min(hi, size);
  if (to <= from) return { first: 0, end: 0 };
  return { first: Math.floor(from / span), end: Math.floor((to - 1) / span) + 1 };
}

/**
 * A tile's px with `gutter` px more on each side where the image goes on,
 * so filtering at its edges blends with its neighbours rather than leaving a seam.
 */
export function withGutter(tile: Span, size: number, gutter: number): Span {
  //@ verify
  //@ type size nat
  //@ type gutter nat
  //@ requires tile.start >= 0 && tile.length > 0 && tile.start + tile.length <= size
  //@ ensures 0 <= \result.start && \result.start <= tile.start
  //@ ensures tile.start + tile.length <= \result.start + \result.length && \result.start + \result.length <= size
  //@ ensures \result.start === Math.max(0, tile.start - gutter)
  //@ ensures \result.start + \result.length === Math.min(size, tile.start + tile.length + gutter)
  const start = Math.max(0, tile.start - gutter);
  return { start, length: Math.min(size, tile.start + tile.length + gutter) - start };
}

/**
 * The tile one level up that holds tile `index`: as spans double, every
 * tile lies inside its parent, so a coarser tile can stand in for it.
 */
export function parentTile(index: number): number {
  //@ verify
  //@ type index nat
  //@ ensures \result >= 0 && 2 * \result <= index && index < 2 * \result + 2
  return Math.floor(index / 2);
}

/** The level with a single tile: the fewest halvings of `longest` image px to fit `tile` px. */
export function topLevel(longest: number, tile: number): number {
  //@ verify
  //@ type longest nat
  //@ type tile nat
  //@ requires tile > 0
  //@ ensures \result >= 0
  //@ ensures longest <= tile * pow2(\result)
  //@ ensures \result === 0 || tile * pow2(\result - 1) < longest
  let level = 0;
  let span = tile;
  while (span < longest) {
    //@ invariant level >= 0 && span === tile * pow2(level)
    //@ invariant level === 0 || tile * pow2(level - 1) < longest
    //@ decreases longest - span
    span = span * 2;
    level = level + 1;
  }
  return level;
}

/**
 * The level to draw at when each screen px shows `downsample` image px:
 * the coarsest whose tiles still have a texture px for every screen px, up
 * to `top`.
 */
export function levelFor(downsample: number, top: number): number {
  //@ verify
  //@ type downsample nat
  //@ type top nat
  //@ ensures 0 <= \result && \result <= top
  //@ ensures pow2(\result) <= downsample || \result === 0
  //@ ensures \result === top || downsample < pow2(\result + 1)
  let level = 0;
  let scale = 1;
  while (level < top && scale * 2 <= downsample) {
    //@ invariant 0 <= level && level <= top && scale === pow2(level)
    //@ invariant scale <= downsample || level === 0
    //@ decreases top - level
    scale = scale * 2;
    level = level + 1;
  }
  return level;
}

/**
 * Two to the `n`: how many image px across a level-`n` tile's texture px
 * stands for.
 */
export function pow2(n: number): number {
  //@ verify
  //@ type n nat
  //@ ensures \result >= 1
  //@ decreases n
  return n === 0 ? 1 : 2 * pow2(n - 1);
}

/** How many tiles a level of a `width` × `height` image has across and down. */
export function levelGrid(width: number, height: number, level: number) {
  const span = TILE_SIZE * pow2(level);
  return { cols: tileCount(width, span), rows: tileCount(height, span) };
}

/**
 * Where a stored tile comes from: the image px it stands for, the px cut
 * for it with a gutter round them, and the size its texture is stored at.
 */
export interface TileCut {
  x: Span;
  y: Span;
  cutX: Span;
  cutY: Span;
  width: number;
  height: number;
}

/** How tile (`col`, `row`) of `level` is cut from a `width` × `height` image. */
export function tileCut(
  image: { width: number; height: number },
  { level, col, row }: { level: number; col: number; row: number },
): TileCut {
  const scale = pow2(level);
  const span = TILE_SIZE * scale;
  const x = tileSpan(col, image.width, span);
  const y = tileSpan(row, image.height, span);
  const cutX = withGutter(x, image.width, TILE_GUTTER * scale);
  const cutY = withGutter(y, image.height, TILE_GUTTER * scale);
  return {
    x,
    y,
    cutX,
    cutY,
    width: Math.ceil(cutX.length / scale),
    height: Math.ceil(cutY.length / scale),
  };
}
