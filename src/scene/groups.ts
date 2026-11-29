//@ backend dafny
import { newId } from "../lib/ids";
import type { NewElement } from "./types";

/*
 * Groups, one level deep: elements that share a `group` id are picked,
 * moved and restacked together. A group can be opened to pick its members
 * one at a time.
 */

export interface GroupItem {
  id: string;
  group?: string;
}

function optStr(s: string | null): string {
  //@ verify
  return s ?? "";
}

function itemGroup(element: GroupItem): string {
  //@ verify
  return element.group ?? "";
}

function containsId(ids: readonly string[], id: string): boolean {
  //@ verify
  //@ decreases ids.length
  if (ids.length === 0) return false;
  // LemmaScript doesn't model `.at()`.
  // eslint-disable-next-line unicorn/prefer-at
  if (ids[ids.length - 1] === id) return true;
  return containsId(ids.slice(0, -1), id);
}

export function _hasMemberWithId(
  elements: readonly GroupItem[],
  group: string,
  id: string,
): boolean {
  //@ verify
  //@ decreases elements.length
  if (elements.length === 0) return false;
  // eslint-disable-next-line unicorn/prefer-at
  const last = elements[elements.length - 1]!;
  if (last.id === id && itemGroup(last) === group) return true;
  return _hasMemberWithId(elements.slice(0, -1), group, id);
}

export function _groupHasSelectedId(
  elements: readonly GroupItem[],
  ids: readonly string[],
  group: string,
): boolean {
  //@ verify
  //@ decreases elements.length
  if (group === "" || elements.length === 0) return false;
  // eslint-disable-next-line unicorn/prefer-at
  const last = elements[elements.length - 1]!;
  if (itemGroup(last) === group && containsId(ids, last.id)) return true;
  return _groupHasSelectedId(elements.slice(0, -1), ids, group);
}

/** The ids of the elements in a group. */
export function membersOf(elements: readonly GroupItem[], group: string): string[] {
  //@ verify
  //@ requires group !== ""
  //@ ensures forall(i, 0 <= i && i < \result.length ==> _hasMemberWithId(elements, group, \result[i]))
  //@ ensures forall(j, 0 <= j && j < elements.length && itemGroup(elements[j]) === group ==> containsId(\result, elements[j].id))
  let out: string[] = [];
  let i = 0;
  while (i < elements.length) {
    //@ invariant 0 <= i && i <= elements.length
    //@ invariant forall(k, 0 <= k && k < out.length ==> _hasMemberWithId(elements.slice(0, i), group, out[k]))
    //@ invariant forall(j, 0 <= j && j < i && itemGroup(elements[j]) === group ==> containsId(out, elements[j].id))
    //@ decreases elements.length - i
    const element = elements[i]!;
    if (itemGroup(element) === group) out = [...out, element.id];
    i++;
  }
  return out;
}

/**
 * `ids` with every other member of their groups added, in the order the
 * elements are drawn, except members of the group open for picking one by one.
 */
export function withGroups(
  elements: readonly GroupItem[],
  ids: readonly string[],
  open: string | null,
): string[] {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < ids.length ==> containsId(\result, ids[i]))
  //@ ensures forall(b, 0 <= b && b < elements.length && itemGroup(elements[b]) !== optStr(open) && _groupHasSelectedId(elements, ids, itemGroup(elements[b])) ==> containsId(\result, elements[b].id))
  //@ ensures forall(k, 0 <= k && k < \result.length ==> containsId(ids, \result[k]) || exists(b, 0 <= b && b < elements.length && elements[b].id === \result[k] && itemGroup(elements[b]) !== optStr(open) && _groupHasSelectedId(elements, ids, itemGroup(elements[b]))))
  const openGroup = optStr(open);
  let groups: string[] = [];
  let i = 0;
  while (i < elements.length) {
    //@ invariant 0 <= i && i <= elements.length
    //@ invariant forall(g, 0 <= g && g < groups.length ==> groups[g] !== openGroup && _groupHasSelectedId(elements.slice(0, i), ids, groups[g]))
    //@ invariant forall(a, 0 <= a && a < i && itemGroup(elements[a]) !== openGroup && _groupHasSelectedId(elements.slice(0, i), ids, itemGroup(elements[a])) ==> containsId(groups, itemGroup(elements[a])))
    //@ decreases elements.length - i
    const element = elements[i]!;
    const g = itemGroup(element);
    if (g !== "" && g !== openGroup && containsId(ids, element.id) && !containsId(groups, g)) {
      groups = [...groups, g];
    }
    i++;
  }
  if (groups.length === 0) return [...ids];
  let out: string[] = [];
  let k = 0;
  while (k < ids.length) {
    //@ invariant 0 <= k && k <= ids.length
    //@ invariant forall(m, 0 <= m && m < k ==> containsId(out, ids[m]))
    //@ invariant forall(p, 0 <= p && p < out.length ==> containsId(ids, out[p]))
    //@ decreases ids.length - k
    const id = ids[k]!;
    if (!containsId(out, id)) out = [...out, id];
    k++;
  }
  let j = 0;
  while (j < elements.length) {
    //@ invariant 0 <= j && j <= elements.length
    //@ invariant forall(m, 0 <= m && m < ids.length ==> containsId(out, ids[m]))
    //@ invariant forall(b, 0 <= b && b < j && containsId(groups, itemGroup(elements[b])) ==> containsId(out, elements[b].id))
    //@ invariant forall(p, 0 <= p && p < out.length ==> containsId(ids, out[p]) || exists(b, 0 <= b && b < j && elements[b].id === out[p] && containsId(groups, itemGroup(elements[b]))))
    //@ decreases elements.length - j
    const element = elements[j]!;
    const g = itemGroup(element);
    if (containsId(groups, g) && !containsId(out, element.id)) {
      out = [...out, element.id];
    }
    j++;
  }
  return out;
}

/** Copies with groups of their own, so pasting or duplicating a group makes a new group. */
export function regroup<T extends Pick<NewElement, "group">>(copies: readonly T[]): T[] {
  const fresh = new Map<string, string>();
  return copies.map((copy) => {
    if (!copy.group) return copy;
    let group = fresh.get(copy.group);
    if (!group) {
      group = newId();
      fresh.set(copy.group, group);
    }
    return { ...copy, group };
  });
}
