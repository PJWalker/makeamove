//@ backend dafny
/*
 * How long a token takes to travel, by how it moves. Proved with
 * LemmaScript: always long enough to notice and short enough not to hold up
 * play, and never quicker for going further.
 */

/** How a token gets about, which decides how its moves play out. */
export type MoveStyle = "burrow" | "fly" | "jump" | "swim" | "teleport" | "walk";

/** How long moving `cells` cells (rounded up) takes, in ms. */
export function moveMs(style: MoveStyle, cells: number): number {
  //@ verify
  //@ requires cells >= 0
  //@ ensures \result >= 200 && \result <= 1100
  //@ ensures style === "teleport" ==> \result === 520
  //@ ensures forall(more: nat, more >= cells ==> moveMs(style, more) >= \result)
  if (style === "teleport") return 520;
  if (style === "jump") return Math.min(800, 340 + 45 * cells);
  if (style === "fly") return Math.min(1000, 380 + 50 * cells);
  if (style === "swim") return Math.min(1100, 320 + 90 * cells);
  if (style === "burrow") return Math.min(1100, 420 + 70 * cells);
  return Math.min(800, 200 + 60 * cells);
}
