//@ backend dafny
/*
 * One-cell moves by keyboard (controller.ts).
 * Proved with LemmaScript: every move lands on a neighbouring cell, up and
 * down on a hex grid zigzag so that two of them go straight, and the opposite
 * move always comes back to where it started. Keys go by the board as it's
 * turned: each quarter turn takes them on to the next way round.
 */

export type Direction = "down" | "left" | "right" | "up";

/** Quarter turns that bring the board back to where it was. */
const WHOLE_TURN = 4;

/** The way across the board that shows where `direction` did, once it's turned a quarter clockwise. */
function quarterBack(direction: Direction): Direction {
  //@ verify
  //@ ensures quarterBack(quarterBack(quarterBack(quarterBack(direction)))) === direction
  if (direction === "up") return "left";
  if (direction === "left") return "down";
  if (direction === "down") return "right";
  return "up";
}

/** The way across a board turned `quarters` clockwise that shows as `direction` on screen. */
export function acrossTurned(direction: Direction, quarters: number): Direction {
  //@ verify
  //@ ensures quarters === 0 ==> \result === direction
  //@ ensures acrossTurned(direction, quarters + 1) === quarterBack(\result)
  //@ ensures acrossTurned(direction, quarters + 4) === \result
  const left = ((quarters % WHOLE_TURN) + WHOLE_TURN) % WHOLE_TURN;
  if (left === 0) return direction;
  const once = quarterBack(direction);
  if (left === 1) return once;
  const twice = quarterBack(once);
  return left === 2 ? twice : quarterBack(twice);
}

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
