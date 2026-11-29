//@ backend dafny
/*
 * Pure threshold-table lookup by character level (systems/types.ts `atLevel`).
 * Proved with LemmaScript: returns the value for the highest threshold <= level,
 * or 0 if no threshold applies.
 */

export interface LevelThreshold {
  from: number;
  value: number;
}

/** Value for the greatest `from <= level` in `entries`, or 0 if none qualifies. */
export function lookupAtLevel(entries: readonly LevelThreshold[], level: number): number {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < entries.length ==> entries[i].from > level) ==> \result === 0
  //@ ensures exists(i, 0 <= i && i < entries.length && entries[i].from <= level) ==> exists(i, 0 <= i && i < entries.length && entries[i].from <= level && entries[i].value === \result && forall(j, 0 <= j && j < entries.length && entries[j].from <= level ==> entries[j].from <= entries[i].from))
  let found = false;
  let bestFrom = 0;
  let out = 0;
  let i = 0;
  while (i < entries.length) {
    //@ invariant 0 <= i && i <= entries.length
    //@ invariant !found ==> out === 0 && forall(k, 0 <= k && k < i ==> entries[k].from > level)
    //@ invariant found ==> exists(k, 0 <= k && k < i && entries[k].from === bestFrom && entries[k].from <= level && entries[k].value === out) && forall(k, 0 <= k && k < i && entries[k].from <= level ==> entries[k].from <= bestFrom)
    //@ decreases entries.length - i
    const entry = entries[i]!;
    if (entry.from <= level && (!found || entry.from > bestFrom)) {
      found = true;
      bestFrom = entry.from;
      out = entry.value;
    }
    i++;
  }
  return out;
}
