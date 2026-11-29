//@ backend dafny
/*
 * Pure Bond forging and advancement rules for Dungeon World 2 (bondStore.ts).
 * Proved with LemmaScript: no self-bonds, full-depth gating, XP refund on type
 * change vs move preservation on reinforcement, and unique advanced moves.
 */

export const FULL_DEPTH = 3;

export interface SharedBond {
  first: string;
  second: string;
  type: string;
  advancedMoves: string[];
}

export interface ForgeBondInput {
  first: string;
  second: string;
  firstDepth: number;
  secondDepth: number;
  type: string;
  hasExisting: boolean;
  existingType: string;
  existingMoves: string[];
}

export interface ForgeBondResult {
  bond: SharedBond;
  refundXp: number;
}

function hasMove(moves: readonly string[], moveId: string): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < moves.length && moves[i] === moveId)
  let i = 0;
  while (i < moves.length) {
    //@ invariant 0 <= i && i <= moves.length
    //@ invariant forall(k, 0 <= k && k < i ==> moves[k] !== moveId)
    //@ decreases moves.length - i
    if (moves[i] === moveId) return true;
    i++;
  }
  return false;
}

/** Plan forging or reinforcing a Bond; returns null if self-bond or depth is below FULL_DEPTH. */
export function planForgeBond(input: ForgeBondInput): ForgeBondResult | null {
  //@ verify
  //@ ensures input.first === input.second || input.firstDepth < FULL_DEPTH || input.secondDepth < FULL_DEPTH <==> \result === null
  //@ ensures \result !== null ==> \result.bond.first !== \result.bond.second && \result.bond.type === input.type
  //@ ensures \result !== null && input.hasExisting && input.existingType === input.type ==> \result.bond.advancedMoves === input.existingMoves && \result.refundXp === 0
  //@ ensures \result !== null && input.hasExisting && input.existingType !== input.type ==> \result.bond.advancedMoves.length === 0 && \result.refundXp === input.existingMoves.length
  //@ ensures \result !== null && !input.hasExisting ==> \result.bond.advancedMoves.length === 0 && \result.refundXp === 0
  //@ ensures \result !== null ==> \result.refundXp >= 0
  if (
    input.first === input.second ||
    input.firstDepth < FULL_DEPTH ||
    input.secondDepth < FULL_DEPTH
  ) {
    return null;
  }
  const ordered = input.first <= input.second;
  const pairFirst = ordered ? input.first : input.second;
  const pairSecond = ordered ? input.second : input.first;
  const sameType = input.hasExisting && input.existingType === input.type;
  const advancedMoves = sameType ? input.existingMoves : [];
  const refundXp = input.hasExisting && !sameType ? input.existingMoves.length : 0;
  return {
    bond: {
      first: pairFirst,
      second: pairSecond,
      type: input.type,
      advancedMoves,
    },
    refundXp,
  };
}

export interface AdvanceBondInput {
  bond: SharedBond;
  firstDepth: number;
  secondDepth: number;
  moveId: string;
}

/** Advance a Bond with a new move; returns null if already unlocked or depth is below FULL_DEPTH. */
export function planAdvanceBond(input: AdvanceBondInput): SharedBond | null {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < input.bond.advancedMoves.length ==> input.bond.advancedMoves[i] !== input.bond.advancedMoves[j]))
  //@ ensures input.firstDepth < FULL_DEPTH || input.secondDepth < FULL_DEPTH || exists(i, 0 <= i && i < input.bond.advancedMoves.length && input.bond.advancedMoves[i] === input.moveId) <==> \result === null
  //@ ensures \result !== null ==> \result.advancedMoves.length === input.bond.advancedMoves.length + 1 && \result.advancedMoves[input.bond.advancedMoves.length] === input.moveId
  //@ ensures \result !== null ==> forall(i, forall(j, 0 <= i && i < j && j < \result.advancedMoves.length ==> \result.advancedMoves[i] !== \result.advancedMoves[j]))
  if (
    input.firstDepth < FULL_DEPTH ||
    input.secondDepth < FULL_DEPTH ||
    hasMove(input.bond.advancedMoves, input.moveId)
  ) {
    return null;
  }
  return {
    ...input.bond,
    advancedMoves: [...input.bond.advancedMoves, input.moveId],
  };
}
