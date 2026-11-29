//@ backend dafny
/*
 * Pure shortcut rebinding and lookup rules (workspace/commands/custom.ts).
 * Proved with LemmaScript: rebinding preserves uniqueness of both action ids
 * and combos, removes the old owner of a stolen combo, and round-trips through
 * action lookup.
 */

export interface KeyBinding {
  action: string;
  combo: string;
}

/** Find the action bound to `combo`, or `""` if none. */
export function findActionForCombo(bindings: readonly KeyBinding[], combo: string): string {
  //@ verify
  //@ requires forall(i, 0 <= i && i < bindings.length ==> bindings[i].action !== "")
  //@ ensures \result === "" ==> forall(i, 0 <= i && i < bindings.length ==> bindings[i].combo !== combo)
  //@ ensures \result !== "" ==> exists(i, 0 <= i && i < bindings.length && bindings[i].action === \result && bindings[i].combo === combo)
  let i = 0;
  while (i < bindings.length) {
    //@ invariant 0 <= i && i <= bindings.length
    //@ invariant forall(k, 0 <= k && k < i ==> bindings[k].combo !== combo)
    //@ decreases bindings.length - i
    const binding = bindings[i]!;
    if (binding.combo === combo) return binding.action;
    i++;
  }
  return "";
}

/**
 * Rebind `action` to `combo` (taking `combo` from any other action that held it),
 * or unbind `action` when `combo === ""`.
 */
export function rebindEntries(
  bindings: readonly KeyBinding[],
  action: string,
  combo: string,
): KeyBinding[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < bindings.length ==> bindings[i].action !== bindings[j].action && bindings[i].combo !== bindings[j].combo))
  //@ requires forall(i, 0 <= i && i < bindings.length ==> bindings[i].action !== "" && bindings[i].combo !== "")
  //@ requires action !== ""
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i].action !== \result[j].action && \result[i].combo !== \result[j].combo))
  //@ ensures forall(i, 0 <= i && i < \result.length ==> \result[i].action !== "" && \result[i].combo !== "")
  //@ ensures combo === "" ==> forall(i, 0 <= i && i < \result.length ==> \result[i].action !== action)
  //@ ensures combo !== "" ==> \result.length >= 1 && \result[\result.length - 1].action === action && \result[\result.length - 1].combo === combo
  let next: KeyBinding[] = [];
  let i = 0;
  while (i < bindings.length) {
    //@ invariant 0 <= i && i <= bindings.length
    //@ invariant forall(a, forall(b, 0 <= a && a < b && b < next.length ==> next[a].action !== next[b].action && next[a].combo !== next[b].combo))
    //@ invariant forall(k, 0 <= k && k < next.length ==> next[k].action !== "" && next[k].combo !== "" && next[k].action !== action && next[k].combo !== combo)
    //@ invariant forall(k, 0 <= k && k < next.length ==> exists(m, 0 <= m && m < i && bindings[m] === next[k]))
    //@ decreases bindings.length - i
    const b = bindings[i]!;
    if (b.action !== action && b.combo !== combo) next = [...next, b];
    i++;
  }
  if (combo !== "") next = [...next, { action, combo }];
  return next;
}
