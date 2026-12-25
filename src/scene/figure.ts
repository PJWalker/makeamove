//@ backend dafny
/*
 * How tall things stand on the scene, for the light: a lamp left to itself
 * hangs over the ground, and a token is a figure standing on it, as tall as it
 * is wide or nearly. Proved with LemmaScript: a figure always ends below a
 * lamp hanging over the same ground, so its shadow comes to an end. A lamp
 * put lower (elevation.ts) may cast shadows as far as it shines.
 */

/** How tall a figure stands, as a share of its width. */
const FIGURE_TALL = 0.9;
/** The tallest a figure stands, in cells. */
const TALLEST = 1.5;
/** How high a lamp hangs, in cells. */
const LAMP_HIGH = 2;

/** How high a lamp hangs over whatever it stands on, in world px, on a grid of `cell`-sized cells. */
export function lampHeight(cell: number): number {
  //@ verify
  //@ type cell real
  //@ type \result real
  //@ requires cell > 0
  //@ ensures \result > 0
  return cell * LAMP_HIGH;
}

/** How tall a token `size` across stands, in world px: the biggest stoop under a lamp. */
export function figureHeight(size: number, cell: number): number {
  //@ verify
  //@ type size real
  //@ type cell real
  //@ type \result real
  //@ requires size >= 0 && cell > 0
  //@ ensures 0 <= \result && \result < lampHeight(cell)
  //@ ensures \result <= size
  return Math.min(size * FIGURE_TALL, cell * TALLEST);
}
