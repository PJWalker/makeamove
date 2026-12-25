//@ backend dafny
/*
 * How high things are over a scene's floor. Everything keeps its own height,
 * and nothing is ever under the ground: what's no higher than the ground
 * stands on it, and so rises and falls with it as it moves, while what's
 * higher (a flying token, a lamp hung from a ceiling) stays at its own height
 * whatever passes beneath. Proved with LemmaScript.
 */

/** The lowest a lamp's flame is over the ground, in cells: one stood on the floor still shines across it. */
const LAMP_LOW = 0.1;

/** How high something with a height of its own is, over ground that high. */
export function standsAt(ground: number, own: number): number {
  //@ verify
  //@ type ground real
  //@ type own real
  //@ type \result real
  //@ ensures \result >= ground && \result >= own
  //@ ensures own <= ground ==> \result === ground
  //@ ensures own >= ground ==> \result === own
  return Math.max(ground, own);
}

/** How high a lamp given a height of its own shines from, over ground that high. */
export function lampStandsAt(ground: number, own: number, cell: number): number {
  //@ verify
  //@ type ground real
  //@ type own real
  //@ type cell real
  //@ type \result real
  //@ requires cell > 0
  //@ ensures \result > ground && \result >= own
  //@ ensures own >= ground + cell ==> \result === own
  return Math.max(ground + cell * LAMP_LOW, own);
}
