//@ backend dafny
/*
 * Which of the six views round a lamp, one for each side of a cube, something
 * shows in, so only those are drawn. Proved with LemmaScript: no view that any
 * of it is in is ever left out.
 */

/** How far `v` is from 0. */
function size(v: number): number {
  //@ verify
  //@ type v real
  //@ type \result real
  //@ ensures \result >= 0 && \result >= v && \result >= -v
  //@ ensures \result == v || \result == -v
  return v < 0 ? -v : v;
}

/**
 * Whether anything in a box may show in the view along one side: a view takes
 * in all that's at least as far along it as it is off to its side. The box
 * goes as far as `end` along the view, and its middle is `across` it from the
 * lamp, with `wide` either way.
 */
export default function mayShow(end: number, across: number, wide: number): boolean {
  //@ verify
  //@ type end real
  //@ type across real
  //@ type wide real
  //@ requires wide >= 0
  // Left out only if it's all behind the lamp, or all further off to one side than even its far end is along.
  //@ ensures !\result ==> end < 0 || across - wide > end || across + wide < -end
  return end >= 0 && end >= size(across) - wide;
}
