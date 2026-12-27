//@ backend dafny
/*
 * How the board turns under the player's fingers and keys (controller.ts),
 * counted in eighths of a turn clockwise. Proved with LemmaScript: a twist
 * does nothing until it's past the slack and then carries on without a jump,
 * letting go moves the board only if it's near a stop, a key always goes on to
 * the next stop, and movement keys never go further than an eighth off.
 */

/** Stops are an eighth of a turn apart. Nearer than this to one counts as being there. */
const THERE = 0.01;
/** How near a stop the board has to be let go to go to it: about 7°. */
const CATCH = 0.16;

/** How far a twist turns the board, once it's past the `slack` that a pinch wobbles by. */
export function pastSlack(twist: number, slack: number): number {
  //@ verify
  //@ type twist real
  //@ type slack real
  //@ type \result real
  //@ requires slack >= 0
  //@ ensures -slack <= twist && twist <= slack ==> \result === 0
  //@ ensures twist > slack ==> \result === twist - slack && \result > 0
  //@ ensures twist < -slack ==> \result === twist + slack && \result < 0
  if (twist > slack) return twist - slack;
  if (twist < -slack) return twist + slack;
  return 0;
}

/** Where the board comes to rest when it's let go at `eighths`: at a stop, if one's near. */
export function letGo(eighths: number): number {
  //@ verify
  //@ type eighths real
  //@ type \result real
  //@ ensures \result - eighths <= CATCH && eighths - \result <= CATCH
  //@ ensures \result === eighths || \result === Math.round(eighths)
  const past = eighths - Math.round(eighths);
  return Math.abs(past) <= CATCH ? eighths - past : eighths;
}

/** The next stop on from `eighths`, clockwise or back. */
export function nextStop(eighths: number, clockwise: boolean): number {
  //@ verify
  //@ type eighths real
  //@ ensures clockwise ==> eighths < \result && \result <= eighths + 1 + THERE
  //@ ensures !clockwise ==> eighths > \result && \result >= eighths - 1 - THERE
  return clockwise ? Math.floor(eighths + THERE) + 1 : -Math.floor(THERE - eighths) - 1;
}

/** How many quarter turns the keys go by: the nearest, or at halfway the one before, so W is up and to the right. */
export function quartersFor(eighths: number): number {
  //@ verify
  //@ type eighths real
  //@ ensures \result * 2 - eighths <= 1 && eighths - \result * 2 <= 1 + THERE
  return -Math.floor((1 + THERE - eighths) / 2);
}
