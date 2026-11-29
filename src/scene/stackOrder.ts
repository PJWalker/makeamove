//@ backend dafny
/*
 * Pure front/back z-order partitioning for scene stacking (scene/stacking.ts).
 * Proved with LemmaScript: preserves total length, places all moved elements
 * above all kept elements for "front" and below for "back".
 */

function containsId(ids: readonly string[], id: string): boolean {
  //@ verify
  //@ decreases ids.length
  if (ids.length === 0) return false;
  // LemmaScript doesn't model `.at()`.
  // eslint-disable-next-line unicorn/prefer-at
  if (ids[ids.length - 1] === id) return true;
  return containsId(ids.slice(0, -1), id);
}

/** Reorder `ids` so elements in `moving` sit at the front (end) or back (start). */
export default function orderFrontBack(
  ids: readonly string[],
  moving: readonly string[],
  to: "back" | "front",
): string[] {
  //@ verify
  //@ ensures \result.length === ids.length
  //@ ensures to === "front" ==> forall(a, forall(b, 0 <= a && a < b && b < \result.length && containsId(moving, \result[a]) ==> containsId(moving, \result[b])))
  //@ ensures to === "back" ==> forall(a, forall(b, 0 <= a && a < b && b < \result.length && !containsId(moving, \result[a]) ==> !containsId(moving, \result[b])))
  let kept: string[] = [];
  let moved: string[] = [];
  let i = 0;
  while (i < ids.length) {
    //@ invariant 0 <= i && i <= ids.length
    //@ invariant kept.length + moved.length === i
    //@ invariant forall(k, 0 <= k && k < kept.length ==> !containsId(moving, kept[k]))
    //@ invariant forall(k, 0 <= k && k < moved.length ==> containsId(moving, moved[k]))
    //@ decreases ids.length - i
    const id = ids[i]!;
    if (containsId(moving, id)) moved = [...moved, id];
    else kept = [...kept, id];
    i++;
  }
  return to === "front" ? [...kept, ...moved] : [...moved, ...kept];
}
