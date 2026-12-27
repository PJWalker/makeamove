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

export interface LabelShiftInput {
  upValue: number;
  downValue: number;
  upLocked: boolean;
  downLocked: boolean;
  sameLabel: boolean;
}

export interface LabelShiftResult {
  ok: boolean;
  upValue: number;
  downValue: number;
  markCondition: boolean;
}

export function shiftLabel(input: LabelShiftInput): LabelShiftResult {
  //@ verify
  //@ requires input.upValue >= MIN_LABEL && input.upValue <= MAX_LABEL
  //@ requires input.downValue >= MIN_LABEL && input.downValue <= MAX_LABEL
  //@ ensures (input.sameLabel || input.upLocked || input.downLocked) ==> (!\result.ok && !\result.markCondition && \result.upValue === input.upValue && \result.downValue === input.downValue)
  //@ ensures (!input.sameLabel && !input.upLocked && !input.downLocked && (input.upValue >= MAX_LABEL || input.downValue <= MIN_LABEL)) ==> (\result.ok && \result.markCondition && \result.upValue === input.upValue && \result.downValue === input.downValue)
  //@ ensures (!input.sameLabel && !input.upLocked && !input.downLocked && input.upValue < MAX_LABEL && input.downValue > MIN_LABEL) ==> (\result.ok && !\result.markCondition && \result.upValue === input.upValue + 1 && \result.downValue === input.downValue - 1 && \result.upValue + \result.downValue === input.upValue + input.downValue)
  //@ ensures \result.upValue >= MIN_LABEL && \result.upValue <= MAX_LABEL
  //@ ensures \result.downValue >= MIN_LABEL && \result.downValue <= MAX_LABEL
  if (input.sameLabel || input.upLocked || input.downLocked) {
    return {
      ok: false,
      upValue: input.upValue,
      downValue: input.downValue,
      markCondition: false,
    };
  }
  if (input.upValue >= MAX_LABEL || input.downValue <= MIN_LABEL) {
    return {
      ok: true,
      upValue: input.upValue,
      downValue: input.downValue,
      markCondition: true,
    };
  }
  return {
    ok: true,
    upValue: input.upValue + 1,
    downValue: input.downValue - 1,
    markCondition: false,
  };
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
