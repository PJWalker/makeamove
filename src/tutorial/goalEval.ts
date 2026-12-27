//@ backend dafny
/*
 * Pure tutorial goal evaluation rules (tutorial/goals.ts).
 * Proved with LemmaScript: "read" goals are never auto-met, non-"tool" goals
 * are irreflexive (an unchanged world never meets them), and missing tallies or
 * pieces never trigger more/fewer/moved/locked.
 */

export type GoalKind =
  | "elevated"
  | "fewer"
  | "locked"
  | "more"
  | "moved"
  | "opened"
  | "read"
  | "restyled"
  | "tilted"
  | "tool"
  | "turned";

export interface GoalSnapshot {
  toolMatches: boolean;
  beforeTilted: boolean;
  nowTilted: boolean;
  beforeAngle: number; //@ type real
  nowAngle: number; //@ type real
  hasBeforeTally: boolean;
  beforeTally: number;
  hasNowTally: boolean;
  nowTally: number;
  hasBeforePiece: boolean;
  beforeX: number; //@ type real
  beforeY: number; //@ type real
  beforeOpen: boolean;
  beforeLocked: boolean;
  beforeElevation: number; //@ type real
  beforeStyle: string;
  hasNowPiece: boolean;
  nowX: number; //@ type real
  nowY: number; //@ type real
  nowOpen: boolean;
  nowLocked: boolean;
  nowElevation: number; //@ type real
  nowStyle: string;
}

function elevationChanged(s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures \result <==> s.hasBeforePiece && s.hasNowPiece && s.nowElevation !== s.beforeElevation
  return s.hasBeforePiece && s.hasNowPiece && s.nowElevation !== s.beforeElevation;
}

function styleChanged(s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures \result <==> s.hasBeforePiece && s.hasNowPiece && s.nowStyle !== s.beforeStyle
  return s.hasBeforePiece && s.hasNowPiece && s.nowStyle !== s.beforeStyle;
}

function hasMoved(s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures \result <==> s.hasBeforePiece && s.hasNowPiece && (s.beforeX !== s.nowX || s.beforeY !== s.nowY)
  return s.hasBeforePiece && s.hasNowPiece && (s.beforeX !== s.nowX || s.beforeY !== s.nowY);
}

function becameLocked(s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures \result <==> s.hasNowPiece && s.nowLocked && !(s.hasBeforePiece && s.beforeLocked)
  return s.hasNowPiece && s.nowLocked && !(s.hasBeforePiece && s.beforeLocked);
}

/** Whether the observed change from `before` to `now` satisfies a goal of `kind`. */
export function evaluateGoal(kind: GoalKind, s: GoalSnapshot): boolean {
  //@ verify
  //@ ensures kind === "read" ==> !\result
  //@ ensures kind === "tool" ==> \result === s.toolMatches
  //@ ensures kind === "more" ==> (\result <==> s.hasBeforeTally && s.hasNowTally && s.nowTally > s.beforeTally)
  //@ ensures kind === "fewer" ==> (\result <==> s.hasBeforeTally && s.hasNowTally && s.nowTally < s.beforeTally)
  //@ ensures kind === "moved" ==> (\result <==> s.hasBeforePiece && s.hasNowPiece && (s.beforeX !== s.nowX || s.beforeY !== s.nowY))
  //@ ensures kind === "elevated" ==> (\result <==> s.hasBeforePiece && s.hasNowPiece && s.nowElevation !== s.beforeElevation)
  //@ ensures kind === "restyled" ==> (\result <==> s.hasBeforePiece && s.hasNowPiece && s.nowStyle !== s.beforeStyle)
  //@ ensures kind === "tilted" ==> (\result <==> s.nowTilted !== s.beforeTilted)
  //@ ensures kind === "turned" ==> (\result <==> s.nowAngle !== s.beforeAngle)
  //@ ensures kind === "opened" ==> (\result <==> s.hasNowPiece && s.nowOpen && !(s.hasBeforePiece && s.beforeOpen))
  //@ ensures kind === "locked" ==> (\result <==> s.hasNowPiece && s.nowLocked && !(s.hasBeforePiece && s.beforeLocked))
  //@ ensures kind !== "tool" && s.beforeTilted === s.nowTilted && s.beforeAngle === s.nowAngle && s.hasBeforeTally === s.hasNowTally && s.beforeTally === s.nowTally && s.hasBeforePiece === s.hasNowPiece && s.beforeX === s.nowX && s.beforeY === s.nowY && s.beforeElevation === s.nowElevation && s.beforeStyle === s.nowStyle && s.beforeOpen === s.nowOpen && s.beforeLocked === s.nowLocked ==> !\result
  if (kind === "read") return false;
  if (kind === "tool") return s.toolMatches;
  if (kind === "more") return s.hasBeforeTally && s.hasNowTally && s.nowTally > s.beforeTally;
  if (kind === "fewer") return s.hasBeforeTally && s.hasNowTally && s.nowTally < s.beforeTally;
  if (kind === "elevated") return elevationChanged(s);
  if (kind === "tilted") return s.nowTilted !== s.beforeTilted;
  if (kind === "turned") return s.nowAngle !== s.beforeAngle;
  if (kind === "restyled") return styleChanged(s);
  if (kind === "moved") return hasMoved(s);
  if (kind === "locked") return becameLocked(s);
  return s.hasNowPiece && s.nowOpen && !(s.hasBeforePiece && s.beforeOpen);
}
