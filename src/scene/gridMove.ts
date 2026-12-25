//@ backend dafny
/*
 * One-cell moves by keyboard (controller.ts).
 * Proved with LemmaScript: every move lands on a neighbouring cell, up and
 * down on a hex grid zigzag so that two of them go straight, and the opposite
 * move always comes back to where it started.
 */

export type Direction = "down" | "left" | "right" | "up";

/** A move in half cells across and rows down, the units both square and hex cells line up in. */
interface GridStep {
  halfCells: number;
  rows: number;
}

/**
 * The move one cell in a direction, from a cell in row `row`. A hex has no
 * neighbour straight above or below it, so on a hex grid those moves lean
 * right from even rows and left from odd ones.
 */
export default function gridStep(direction: Direction, hex: boolean, row: number): GridStep {
  //@ verify
  //@ ensures direction === "left" ==> \result.halfCells === -2 && \result.rows === 0
  //@ ensures direction === "right" ==> \result.halfCells === 2 && \result.rows === 0
  //@ ensures direction === "up" ==> \result.rows === -1
  //@ ensures direction === "down" ==> \result.rows === 1
  //@ ensures !hex && \result.rows !== 0 ==> \result.halfCells === 0
  //@ ensures hex && \result.rows !== 0 ==> \result.halfCells === 1 || \result.halfCells === -1
  //@ ensures \result.rows !== 0 ==> gridStep(direction, hex, row + \result.rows).halfCells === -\result.halfCells
  //@ ensures direction === "up" ==> gridStep("down", hex, row + \result.rows).halfCells === -\result.halfCells
  //@ ensures direction === "down" ==> gridStep("up", hex, row + \result.rows).halfCells === -\result.halfCells
  if (direction === "left") return { halfCells: -2, rows: 0 };
  if (direction === "right") return { halfCells: 2, rows: 0 };
  const rows = direction === "up" ? -1 : 1;
  if (!hex) return { halfCells: 0, rows };
  return { halfCells: row % 2 === 0 ? 1 : -1, rows };
}
