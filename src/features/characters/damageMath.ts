//@ backend dafny
/*
 * Pure HP / temporary HP damage-soak and healing arithmetic (resolution.ts).
 * Proved with LemmaScript: temporary HP soaks damage first, neither temp HP
 * nor HP ever goes below zero, and healing never exceeds max HP.
 */

export interface DamageSoakResult {
  soaked: number;
  hpDamage: number;
  nextTempHp: number;
  nextHp: number;
}

/** Soak `damage` through `tempHp` first, then reduce `hp` without dropping below 0. */
export function soakDamage(hp: number, tempHp: number, damage: number): DamageSoakResult {
  //@ verify
  //@ requires hp >= 0 && tempHp >= 0 && damage >= 0
  //@ ensures \result.soaked >= 0 && \result.soaked <= tempHp && \result.soaked <= damage
  //@ ensures \result.hpDamage >= 0 && \result.soaked + \result.hpDamage === damage
  //@ ensures \result.nextTempHp === tempHp - \result.soaked && \result.nextTempHp >= 0
  //@ ensures \result.nextHp >= 0 && \result.nextHp <= hp
  //@ ensures \result.hpDamage === 0 ==> \result.nextHp === hp
  //@ ensures \result.nextTempHp > 0 ==> \result.hpDamage === 0
  const soaked = Math.min(tempHp, damage);
  const hpDamage = damage - soaked;
  const nextTempHp = tempHp - soaked;
  const nextHp = Math.max(0, hp - hpDamage);
  return { soaked, hpDamage, nextTempHp, nextHp };
}
