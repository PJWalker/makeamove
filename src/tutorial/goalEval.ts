//@ backend dafny
/*
 * Pure tutorial goal evaluation rules (tutorial/goals.ts).
 * Proved with LemmaScript: "read" goals are never auto-met, non-"tool" goals
 * are irreflexive (an unchanged world never meets them), and missing tallies or
 * pieces never trigger more/fewer/moved.
 */

export type GoalKind = "fewer" | "more" | "moved" | "opened" | "read" | "tool";

export interface GoalSnapshot {
  toolMatches: boolean;
  hasBeforeTally: boolean;
  beforeTally: number;
  hasNowTally: boolean;
  nowTally: number;
  hasBeforePiece: boolean;
  beforeX: number; //@ type real
  beforeY: number; //@ type real
  beforeOpen: boolean;
  hasNowPiece: boolean;
  nowX: number; //@ type real
  nowY: number; //@ type real
  nowOpen: boolean;
}

/** Whether the observed change from `before` to `now` satisfies a goal of `kind`. */
export function evaluateGoal(kind: GoalKind, s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures kind === "read" ==> !\result
  //@ ensures kind === "tool" ==> \result === s.toolMatches
  //@ ensures kind === "more" ==> (\result <==> s.hasBeforeTally && s.hasNowTally && s.nowTally > s.beforeTally)
  //@ ensures kind === "fewer" ==> (\result <==> s.hasBeforeTally && s.hasNowTally && s.nowTally < s.beforeTally)
  //@ ensures kind === "moved" ==> (\result <==> s.hasBeforePiece && s.hasNowPiece && (s.beforeX !== s.nowX || s.beforeY !== s.nowY))
  //@ ensures kind === "opened" ==> (\result <==> s.hasNowPiece && s.nowOpen && !(s.hasBeforePiece && s.beforeOpen))
  //@ ensures kind !== "tool" && s.hasBeforeTally === s.hasNowTally && s.beforeTally === s.nowTally && s.hasBeforePiece === s.hasNowPiece && s.beforeX === s.nowX && s.beforeY === s.nowY && s.beforeOpen === s.nowOpen ==> !\result
  if (kind === "read") return false;
  if (kind === "tool") return s.toolMatches;
  if (kind === "more") return s.hasBeforeTally && s.hasNowTally && s.nowTally > s.beforeTally;
  if (kind === "fewer") return s.hasBeforeTally && s.hasNowTally && s.nowTally < s.beforeTally;
  if (kind === "moved") {
    return s.hasBeforePiece && s.hasNowPiece && (s.beforeX !== s.nowX || s.beforeY !== s.nowY);
  }
  return s.hasNowPiece && s.nowOpen && !(s.hasBeforePiece && s.beforeOpen);
}
