//@ backend dafny
/*
 * Pure level-scaling formulas for D&D 5.5e (systems/dnd55e/index.ts).
 * Proved with LemmaScript: ability modifier monotonicity, proficiency bonus
 * bounds in [2, 6] across levels 1..20, stepped-table lookup, cantrips known,
 * and pact magic slot/level bounds.
 */
/* eslint-disable @typescript-eslint/no-magic-numbers */

export interface LevelStep {
  from: number;
  value: number;
}

export interface PactMagicSlots {
  slots: number;
  level: number;
}

/** Ability modifier for a score: floor((score - 10) / 2). */
export function modifierOf(score: number): number {
  //@ verify
  //@ ensures score === 10 ==> \result === 0
  //@ ensures modifierOf(score + 2) === \result + 1
  return Math.floor((score - 10) / 2);
}

/** Proficiency Bonus by character level. */
export function proficiencyAt(level: number): number {
  //@ verify
  //@ ensures \result >= 2
  //@ ensures 1 <= level && level <= 20 ==> 2 <= \result && \result <= 6
  //@ ensures level <= 4 ==> \result === 2
  //@ ensures 5 <= level && level <= 8 ==> \result === 3
  //@ ensures 9 <= level && level <= 12 ==> \result === 4
  //@ ensures 13 <= level && level <= 16 ==> \result === 5
  //@ ensures 17 <= level && level <= 20 ==> \result === 6
  return 2 + Math.floor((Math.max(1, level) - 1) / 4);
}

/** By level, from a table of (from-level, value) steps: returns the last step with `level >= from`, or 0. */
export function steppedValue(level: number, steps: readonly LevelStep[]): number {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < steps.length ==> level < steps[i].from) ==> \result === 0
  //@ ensures exists(i, 0 <= i && i < steps.length && level >= steps[i].from) ==> exists(i, 0 <= i && i < steps.length && steps[i].value === \result)
  let v = 0;
  let i = 0;
  while (i < steps.length) {
    //@ invariant 0 <= i && i <= steps.length
    //@ invariant forall(k, 0 <= k && k < i ==> level < steps[k].from) ==> v === 0
    //@ invariant exists(k, 0 <= k && k < i && level >= steps[k].from) ==> exists(k, 0 <= k && k < i && steps[k].value === v)
    //@ decreases steps.length - i
    const step = steps[i]!;
    if (level >= step.from) v = step.value;
    i++;
  }
  return v;
}

/** How many cantrips a class knows at a level: one more at 4 and 10. */
export function cantripsKnown(classId: string, level: number): number {
  //@ verify
  //@ ensures classId === "paladin" || classId === "ranger" ==> \result === 0
  //@ ensures 0 <= \result && \result <= 6
  //@ ensures classId !== "paladin" && classId !== "ranger" ==> 2 <= \result && \result <= 6
  if (classId === "paladin" || classId === "ranger") return 0;
  let base = 2;
  if (classId === "cleric" || classId === "wizard") base = 3;
  else if (classId === "sorcerer") base = 4;
  return base + (level >= 4 ? 1 : 0) + (level >= 10 ? 1 : 0);
}

const PACT_SLOTS: readonly LevelStep[] = [
  { from: 1, value: 1 },
  { from: 2, value: 2 },
  { from: 11, value: 3 },
  { from: 17, value: 4 },
];

/** Warlock Pact Magic slot count and slot level by character level. */
export function pactMagic(level: number): PactMagicSlots {
  //@ verify
  //@ requires level >= 1
  //@ ensures 1 <= \result.slots && \result.slots <= 4
  //@ ensures 1 <= \result.level && \result.level <= 5
  //@ ensures level >= 9 ==> \result.level === 5
  return {
    slots: steppedValue(level, PACT_SLOTS),
    level: Math.min(5, Math.floor((level + 1) / 2)),
  };
}
