//@ backend dafny
/*
 * Matching what characters gained with where it came from, to show items
 * changing hands. Proved with LemmaScript: an item only ever comes from
 * somewhere that lost the same item, and nothing lost is given out twice.
 */

/** The first of `losses` that's `key` and isn't `taken` yet, or -1. */
function firstFree(losses: string[], key: string, taken: number[]): number {
  //@ verify
  //@ ensures \result >= -1 && \result < losses.length
  //@ ensures \result !== -1 ==> losses[\result] === key
  //@ ensures \result !== -1 ==> forall(k: nat, k < taken.length ==> taken[k] !== \result)
  for (let at = 0; at < losses.length; at++) {
    //@ invariant 0 <= at && at <= losses.length
    //@ decreases losses.length - at
    // `taken` holds the few items that change hands at once.
    // eslint-disable-next-line react-doctor/js-set-map-lookups
    if (losses[at] === key && !taken.includes(at)) return at;
  }
  return -1;
}

/** For each of `gains`, which of `losses` it came from, or -1 if none. */
export default function pairUp(gains: string[], losses: string[]): number[] {
  //@ verify
  //@ ensures \result.length === gains.length
  //@ ensures forall(i: nat, i < \result.length ==> \result[i] >= -1 && \result[i] < losses.length)
  //@ ensures forall(i: nat, i < \result.length && \result[i] !== -1 ==> losses[\result[i]] === gains[i])
  //@ ensures forall(i: nat, forall(j: nat, i < j && j < \result.length && \result[i] !== -1 ==> \result[i] !== \result[j]))
  const from: number[] = [];
  for (let at = 0; at < gains.length; at++) {
    //@ invariant 0 <= at && at <= gains.length
    //@ invariant from.length === at
    //@ invariant forall(i: nat, i < from.length ==> from[i] >= -1 && from[i] < losses.length)
    //@ invariant forall(i: nat, i < from.length && from[i] !== -1 ==> losses[from[i]] === gains[i])
    //@ invariant forall(i: nat, forall(j: nat, i < j && j < from.length && from[i] !== -1 ==> from[i] !== from[j]))
    //@ decreases gains.length - at
    from.push(firstFree(losses, gains[at]!, from));
  }
  return from;
}
