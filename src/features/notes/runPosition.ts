//@ backend dafny
/*
 * Mapping a flat-text character offset back to its ProseMirror editor position
 * via binary search over sorted runs. Proved with LemmaScript.
 */

export interface TextRun {
  offset: number;
  position: number;
  atom: boolean;
}

/**
 * The rightmost run whose `offset <= target`, for a non-empty list of runs
 * sorted by `offset`.
 */
export function findRunIndex(runs: readonly TextRun[], target: number): number {
  //@ verify
  //@ requires runs.length > 0
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < runs.length ==> runs[i].offset <= runs[j].offset))
  //@ requires runs[0].offset <= target
  //@ ensures 0 <= \result && \result < runs.length
  //@ ensures runs[\result].offset <= target
  //@ ensures \result === runs.length - 1 || target < runs[\result + 1].offset
  let lo = 0;
  let hi = runs.length - 1;
  while (lo < hi) {
    //@ invariant 0 <= lo && lo <= hi && hi < runs.length
    //@ invariant runs[lo].offset <= target
    //@ invariant hi === runs.length - 1 || target < runs[hi + 1].offset
    //@ decreases hi - lo
    const mid = Math.floor((lo + hi + 1) / 2);
    if (runs[mid]!.offset <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The editor position of `offset` within `run`, or -1 for a block break. */
export function offsetInRun(run: TextRun, offset: number): number {
  //@ verify
  //@ requires run.offset <= offset
  //@ ensures run.position < 0 <==> \result === -1
  //@ ensures run.position >= 0 && run.atom ==> \result === run.position
  //@ ensures run.position >= 0 && !run.atom ==> \result === run.position + offset - run.offset
  //@ ensures \result === -1 || \result >= 0
  if (run.position < 0) return -1;
  return run.atom ? run.position : run.position + offset - run.offset;
}

/** The editor position of a character of the text, or -1 between blocks. */
export function positionOfRun(runs: readonly TextRun[], offset: number): number {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < runs.length ==> runs[i].offset <= runs[j].offset))
  //@ requires runs.length === 0 || runs[0].offset <= offset
  //@ ensures runs.length === 0 ==> \result === -1
  //@ ensures \result === -1 || \result >= 0
  if (runs.length === 0) return -1;
  const lo = findRunIndex(runs, offset);
  return offsetInRun(runs[lo]!, offset);
}
