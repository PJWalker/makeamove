//@ backend dafny

/*
 * Pure Masks: A New Generation rules that the character sheet and commands
 * share: Label shifting with bounds and locks, Potential advancement,
 * Team pool adjustments, and Condition knockout checks.
 */

export const MIN_LABEL = -2;
export const MAX_LABEL = 3;
export const MAX_POTENTIAL = 5;
export const MAJOR_ADVANCE_THRESHOLD = 5;
export const MAX_PC_CONDITIONS = 5;

export interface LabelShift {
  /** The Label's value. */
  value: number;
  /** How many more shifts up than down the character has made: Labels shift in pairs. */
  balance: number;
}

/** Shift a Label one step. A locked Label, or one already at the end of the track, stays put. */
export function shiftLabel(now: LabelShift, up: boolean, locked: boolean): LabelShift {
  //@ verify
  //@ requires now.value >= MIN_LABEL && now.value <= MAX_LABEL
  //@ ensures \result.value >= MIN_LABEL && \result.value <= MAX_LABEL
  //@ ensures \result.balance - now.balance === \result.value - now.value
  //@ ensures locked ==> \result.value === now.value
  //@ ensures (!locked && up && now.value < MAX_LABEL) ==> \result.value === now.value + 1
  //@ ensures (!locked && !up && now.value > MIN_LABEL) ==> \result.value === now.value - 1
  if (locked) return now;
  if (up) {
    if (now.value >= MAX_LABEL) return now;
    return { value: now.value + 1, balance: now.balance + 1 };
  }
  if (now.value <= MIN_LABEL) return now;
  return { value: now.value - 1, balance: now.balance - 1 };
}

export function markPotential(current: number, by: number): number {
  //@ verify
  //@ requires current >= 0 && current <= MAX_POTENTIAL
  //@ ensures \result >= 0 && \result <= MAX_POTENTIAL
  //@ ensures by >= 0 ==> \result >= current
  //@ ensures by <= 0 ==> \result <= current
  const next = current + by;
  if (next < 0) return 0;
  if (next > MAX_POTENTIAL) return MAX_POTENTIAL;
  return next;
}

export function canAdvance(potential: number): boolean {
  //@ verify
  //@ requires potential >= 0 && potential <= MAX_POTENTIAL
  //@ ensures \result === (potential >= MAX_POTENTIAL)
  return potential >= MAX_POTENTIAL;
}

export function canTakeMajorAdvance(advances: number): boolean {
  //@ verify
  //@ requires advances >= 0
  //@ ensures \result === (advances >= MAJOR_ADVANCE_THRESHOLD)
  return advances >= MAJOR_ADVANCE_THRESHOLD;
}

export function isTakenOut(marked: number, maxConditions: number): boolean {
  //@ verify
  //@ requires marked >= 0
  //@ requires maxConditions >= 1 && maxConditions <= MAX_PC_CONDITIONS
  //@ ensures \result === (marked >= maxConditions)
  return marked >= maxConditions;
}
