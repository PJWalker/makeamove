//@ backend dafny
/*
 * Pure dice subtotal and signed-term total arithmetic (chat/rollState.ts).
 * Proved with LemmaScript: subtotals sum only kept, non-disabled dice, and
 * roll totals equal the exact signed sum of term subtotals.
 */

export interface DieFace {
  value: number;
  kept: boolean;
  disabled: boolean;
}

export interface SignedTerm {
  sign: -1 | 1;
  amount: number;
}

export function _diceSum(dice: readonly DieFace[]): number {
  //@ verify
  //@ decreases dice.length
  if (dice.length === 0) return 0;
  // LemmaScript doesn't model `.at()`.
  // eslint-disable-next-line unicorn/prefer-at
  const last = dice[dice.length - 1]!;
  return _diceSum(dice.slice(0, -1)) + (last.kept && !last.disabled ? last.value : 0);
}

/** Sum of kept, non-disabled dice values. */
export function sumKeptDice(dice: readonly DieFace[]): number {
  //@ verify
  //@ ensures \result === _diceSum(dice)
  //@ ensures forall(i, 0 <= i && i < dice.length ==> dice[i].value >= 0) ==> \result >= 0
  let total = 0;
  let i = 0;
  while (i < dice.length) {
    //@ invariant 0 <= i && i <= dice.length
    //@ invariant total === _diceSum(dice.slice(0, i))
    //@ invariant forall(k, 0 <= k && k < i ==> dice[k].value >= 0) ==> total >= 0
    //@ decreases dice.length - i
    const die = dice[i]!;
    if (die.kept && !die.disabled) total += die.value;
    i++;
  }
  return total;
}

export function _termsSum(terms: readonly SignedTerm[]): number {
  //@ verify
  //@ decreases terms.length
  if (terms.length === 0) return 0;
  // eslint-disable-next-line unicorn/prefer-at
  const last = terms[terms.length - 1]!;
  return _termsSum(terms.slice(0, -1)) + last.sign * last.amount;
}

/** Signed sum of roll term subtotals/values. */
export function sumSignedTerms(terms: readonly SignedTerm[]): number {
  //@ verify
  //@ ensures \result === _termsSum(terms)
  let total = 0;
  let i = 0;
  while (i < terms.length) {
    //@ invariant 0 <= i && i <= terms.length
    //@ invariant total === _termsSum(terms.slice(0, i))
    //@ decreases terms.length - i
    const term = terms[i]!;
    total += term.sign * term.amount;
    i++;
  }
  return total;
}
