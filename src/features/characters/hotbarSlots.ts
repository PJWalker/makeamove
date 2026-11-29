//@ backend dafny
/*
 * Pure slot-list operations for the hotbar (hotbar.ts): pinning, unpinning,
 * shifting, and reordering within MAX_SLOTS. Proved with LemmaScript.
 */

export const MAX_SLOTS = 12;

function indexOfSlot(slots: readonly string[], id: string): number {
  //@ verify
  //@ ensures \result === -1 || (0 <= \result && \result < slots.length && slots[\result] === id)
  //@ ensures \result === -1 ==> forall(i, 0 <= i && i < slots.length ==> slots[i] !== id)
  //@ ensures \result >= 0 ==> forall(i, 0 <= i && i < \result ==> slots[i] !== id)
  let i = 0;
  while (i < slots.length) {
    //@ invariant 0 <= i && i <= slots.length
    //@ invariant forall(k, 0 <= k && k < i ==> slots[k] !== id)
    //@ decreases slots.length - i
    if (slots[i] === id) return i;
    i++;
  }
  return -1;
}

/** Pin to the end; already-pinned ids stay where they are. */
export function pin(slots: string[], id: string): string[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < slots.length ==> slots[i] !== slots[j]))
  //@ requires slots.length <= MAX_SLOTS
  //@ ensures \result.length <= MAX_SLOTS
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  //@ ensures exists(i, 0 <= i && i < slots.length && slots[i] === id) ==> \result === slots
  //@ ensures !exists(i, 0 <= i && i < slots.length && slots[i] === id) && slots.length < MAX_SLOTS ==> \result.length === slots.length + 1 && \result[slots.length] === id
  if (indexOfSlot(slots, id) !== -1 || slots.length >= MAX_SLOTS) return slots;
  return [...slots, id];
}

export function unpin(slots: string[], id: string): string[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < slots.length ==> slots[i] !== slots[j]))
  //@ ensures \result.length <= slots.length
  //@ ensures forall(i, 0 <= i && i < \result.length ==> \result[i] !== id)
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  //@ ensures exists(i, 0 <= i && i < slots.length && slots[i] === id) ? \result.length === slots.length - 1 : \result.length === slots.length
  const at = indexOfSlot(slots, id);
  if (at === -1) return [...slots];
  return [...slots.slice(0, at), ...slots.slice(at + 1)];
}

/** Move a slot one place left (-1) or right (+1). */
export function shift(slots: string[], id: string, by: -1 | 1): string[] {
  //@ verify
  //@ requires by === -1 || by === 1
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < slots.length ==> slots[i] !== slots[j]))
  //@ ensures \result.length === slots.length
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  const index = indexOfSlot(slots, id);
  const nextIndex = index + by;
  if (index < 0 || nextIndex < 0 || nextIndex >= slots.length) return slots;
  const left = slots[index]!;
  const right = slots[nextIndex]!;
  return slots.with(index, right).with(nextIndex, left);
}

/** Put a slot at a position among the other slots (counted with it lifted out). */
export function placeAt(slots: string[], id: string, index: number): string[] {
  //@ verify
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < slots.length ==> slots[i] !== slots[j]))
  //@ ensures \result.length === slots.length
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.length ==> \result[i] !== \result[j]))
  //@ ensures exists(i, 0 <= i && i < slots.length && slots[i] === id) && 0 <= index && index < slots.length ==> \result[index] === id
  if (indexOfSlot(slots, id) === -1) return slots;
  const rest = unpin(slots, id);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}
