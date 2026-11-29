//@ backend dafny
/*
 * Discrete grid distance metrics and range buckets (measure.ts).
 * Proved with LemmaScript: non-negativity, identity of indiscernibles,
 * symmetry, bounds, and exact range partitioning.
 */

export type DiscreteDiagonalRule = "alternate" | "one";

export interface AxialHex {
  q: number;
  r: number;
}

export interface RangeBounds {
  normal: number; //@ type real
  hasLong: boolean;
  long: number; //@ type real
}

export type RangeBand = "long" | "normal" | "out";

/** How many cells a move of `di × dj` cells counts as under a discrete diagonal rule. */
export function discreteSteps(di: number, dj: number, rule: DiscreteDiagonalRule): number {
  //@ verify
  //@ ensures \result >= 0
  //@ ensures \result === 0 <==> di === 0 && dj === 0
  //@ ensures \result === discreteSteps(dj, di, rule)
  //@ ensures \result === discreteSteps(-di, -dj, rule)
  //@ ensures Math.max(Math.abs(di), Math.abs(dj)) <= \result && \result <= Math.abs(di) + Math.abs(dj)
  //@ ensures rule === "one" ==> \result === Math.max(Math.abs(di), Math.abs(dj))
  const a = Math.abs(di);
  const b = Math.abs(dj);
  const long = Math.max(a, b);
  const short = Math.min(a, b);
  return rule === "alternate" ? long + Math.floor(short / 2) : long;
}

/** Hexes between two hexes in axial coordinates. */
export function hexDistance(a: AxialHex, b: AxialHex): number {
  //@ verify
  //@ ensures \result >= 0
  //@ ensures \result === 0 <==> a.q === b.q && a.r === b.r
  //@ ensures \result === hexDistance(b, a)
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.floor((Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2);
}

/** Whether a distance is within a range, at long range, or out of it. */
export function classifyRange(distance: number, range: RangeBounds): RangeBand {
  //@ verify
  //@ type distance real
  //@ ensures distance <= range.normal <==> \result === "normal"
  //@ ensures distance > range.normal && range.hasLong && distance <= range.long <==> \result === "long"
  //@ ensures distance > range.normal && (!range.hasLong || distance > range.long) <==> \result === "out"
  if (distance <= range.normal) return "normal";
  if (range.hasLong && distance <= range.long) return "long";
  return "out";
}
