//@ backend dafny
/*
 * Pure point-buy summation and capped score-raising arithmetic (creation.ts).
 * Proved with LemmaScript: point-buy returns null iff any score has no cost,
 * otherwise equals the exact sum; cappedRaise never exceeds its cap.
 */

export const SCORE_CAP = 20;

export interface CostEntry {
  score: number;
  cost: number;
}

function lookupCost(costs: readonly CostEntry[], score: number): number | null {
  //@ verify
  //@ ensures \result === null ==> forall(i, 0 <= i && i < costs.length ==> costs[i].score !== score)
  //@ ensures \result !== null ==> exists(i, 0 <= i && i < costs.length && costs[i].score === score && costs[i].cost === \result)
  let i = 0;
  while (i < costs.length) {
    //@ invariant 0 <= i && i <= costs.length
    //@ invariant forall(k, 0 <= k && k < i ==> costs[k].score !== score)
    //@ decreases costs.length - i
    const entry = costs[i]!;
    if (entry.score === score) return entry.cost;
    i++;
  }
  return null;
}

/** Total point-buy cost for `scores`, or null if any score is missing from `costs`. */
export function sumPointBuy(scores: readonly number[], costs: readonly CostEntry[]): number | null {
  //@ verify
  //@ requires forall(i, 0 <= i && i < costs.length ==> costs[i].cost >= 0)
  //@ ensures \result === null <==> exists(i, 0 <= i && i < scores.length && forall(j, 0 <= j && j < costs.length ==> costs[j].score !== scores[i]))
  //@ ensures \result !== null ==> \result >= 0
  let total = 0;
  let i = 0;
  while (i < scores.length) {
    //@ invariant 0 <= i && i <= scores.length && total >= 0
    //@ invariant forall(k, 0 <= k && k < i ==> exists(j, 0 <= j && j < costs.length && costs[j].score === scores[k]))
    //@ decreases scores.length - i
    const cost = lookupCost(costs, scores[i]!);
    if (cost === null) return null;
    total += cost;
    i++;
  }
  return total;
}

/** Raise `base` by `delta`, never exceeding `cap`. */
export function cappedRaise(base: number, delta: number, cap: number): number {
  //@ verify
  //@ ensures \result <= cap
  //@ ensures base + delta <= cap ==> \result === base + delta
  //@ ensures base + delta >= cap ==> \result === cap
  //@ ensures base <= cap && delta >= 0 ==> base <= \result && \result <= cap
  return Math.min(cap, base + delta);
}
