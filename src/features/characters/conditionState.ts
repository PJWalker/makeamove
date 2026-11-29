//@ backend dafny
/*
 * Pure condition state transitions (sheet.ts): maintains lockedConditions ⊆
 * conditions and uniqueness across clear, marked, and locked transitions.
 * Proved with LemmaScript.
 */

export type ConditionState = "clear" | "locked" | "marked";

export interface ConditionLists {
  conditions: string[];
  lockedConditions: string[];
}

function containsCondition(list: readonly string[], condition: string): boolean {
  //@ verify
  //@ decreases list.length
  if (list.length === 0) return false;
  // LemmaScript doesn't model `.at()`.
  // eslint-disable-next-line unicorn/prefer-at
  if (list[list.length - 1] === condition) return true;
  return containsCondition(list.slice(0, -1), condition);
}

function addUnique(list: readonly string[], condition: string): string[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < list.length ==> list[i] !== list[j]))
  //@ ensures containsCondition(\result, condition)
  //@ ensures forall(x: string, containsCondition(\result, x) <==> (x === condition || containsCondition(list, x)))
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  if (containsCondition(list, condition)) return [...list];
  return [...list, condition];
}

function removeOne(list: readonly string[], condition: string): string[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < list.length ==> list[i] !== list[j]))
  //@ ensures !containsCondition(\result, condition)
  //@ ensures forall(x: string, containsCondition(\result, x) <==> (x !== condition && containsCondition(list, x)))
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  let out: string[] = [];
  let i = 0;
  while (i < list.length) {
    //@ invariant 0 <= i && i <= list.length
    //@ invariant !containsCondition(out, condition)
    //@ invariant forall(x: string, containsCondition(out, x) <==> (x !== condition && containsCondition(list.slice(0, i), x)))
    //@ invariant forall(a, forall(b, 0 <= a && a < b && b < out.length ==> out[a] !== out[b]))
    //@ decreases list.length - i
    const item = list[i]!;
    if (item !== condition) out = [...out, item];
    i++;
  }
  return out;
}

/** Update a character's condition and locked-condition lists for one condition. */
export function applyConditionState(
  lists: ConditionLists,
  condition: string,
  state: ConditionState,
): ConditionLists {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < lists.conditions.length ==> lists.conditions[i] !== lists.conditions[j]))
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < lists.lockedConditions.length ==> lists.lockedConditions[i] !== lists.lockedConditions[j]))
  //@ requires forall(x: string, containsCondition(lists.lockedConditions, x) ==> containsCondition(lists.conditions, x))
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.conditions.length ==> \result.conditions[i] !== \result.conditions[j]))
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.lockedConditions.length ==> \result.lockedConditions[i] !== \result.lockedConditions[j]))
  //@ ensures forall(x: string, containsCondition(\result.lockedConditions, x) ==> containsCondition(\result.conditions, x))
  //@ ensures state === "clear" ==> !containsCondition(\result.conditions, condition) && !containsCondition(\result.lockedConditions, condition)
  //@ ensures state === "marked" ==> containsCondition(\result.conditions, condition) && !containsCondition(\result.lockedConditions, condition)
  //@ ensures state === "locked" ==> containsCondition(\result.conditions, condition) && containsCondition(\result.lockedConditions, condition)
  const conditions =
    state === "clear"
      ? removeOne(lists.conditions, condition)
      : addUnique(lists.conditions, condition);
  const lockedConditions =
    state === "locked"
      ? addUnique(lists.lockedConditions, condition)
      : removeOne(lists.lockedConditions, condition);
  return { conditions, lockedConditions };
}
