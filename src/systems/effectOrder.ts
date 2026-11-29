//@ backend dafny
/*
 * Deterministic ordering and arithmetic operations for the effect resolver
 * (systems/effects.ts). Proved with LemmaScript: strict phase ordering
 * (set < add < multiply < min/max), strict weak ordering across priority bands
 * and source order, and exact per-operation semantics.
 */

export type ModifyOp = "add" | "max" | "min" | "multiply" | "set";

export interface EffectOrderKey {
  priority: number;
  op: ModifyOp;
  order: number;
}

const PHASE_MULTIPLY = 2;
const PHASE_CLAMP = 3;

/** Phase rank within a priority band: set (0), add (1), multiply (2), min/max (3). */
export function effectPhase(op: ModifyOp): number {
  //@ verify
  //@ ensures 0 <= \result && \result <= PHASE_CLAMP
  //@ ensures op === "set" <==> \result === 0
  //@ ensures op === "add" <==> \result === 1
  //@ ensures op === "multiply" <==> \result === PHASE_MULTIPLY
  //@ ensures (op === "min" || op === "max") <==> \result === PHASE_CLAMP
  if (op === "set") return 0;
  if (op === "add") return 1;
  if (op === "multiply") return PHASE_MULTIPLY;
  return PHASE_CLAMP;
}

/** Comparator for two modifiers: priority, then phase, then source order. */
export function compareEffectKeys(a: EffectOrderKey, b: EffectOrderKey): number {
  //@ verify
  //@ ensures compareEffectKeys(a, a) === 0
  //@ ensures compareEffectKeys(a, b) < 0 <==> compareEffectKeys(b, a) > 0
  //@ ensures a.priority < b.priority ==> \result < 0
  //@ ensures a.priority === b.priority && effectPhase(a.op) < effectPhase(b.op) ==> \result < 0
  //@ ensures a.priority === b.priority && effectPhase(a.op) === effectPhase(b.op) && a.order < b.order ==> \result < 0
  //@ ensures a.order !== b.order ==> \result !== 0
  if (a.priority !== b.priority) return a.priority - b.priority;
  const pa = effectPhase(a.op);
  const pb = effectPhase(b.op);
  if (pa !== pb) return pa - pb;
  return a.order - b.order;
}

/** Apply one modify operation to `before`. */
export function applyModifyOp(before: number, op: ModifyOp, value: number): number {
  //@ verify
  //@ type before real
  //@ type value real
  //@ type \result real
  //@ ensures op === "set" ==> \result === value
  //@ ensures op === "add" ==> \result === before + value
  //@ ensures op === "multiply" ==> \result === before * value
  //@ ensures op === "min" ==> \result >= before && \result >= value && (\result === before || \result === value)
  //@ ensures op === "max" ==> \result <= before && \result <= value && (\result === before || \result === value)
  if (op === "set") return value;
  if (op === "add") return before + value;
  if (op === "multiply") return before * value;
  if (op === "min") return Math.max(before, value);
  return Math.min(before, value);
}
