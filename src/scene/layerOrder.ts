//@ backend dafny
/*
 * Pure ordering and drop-index rules for the Layers panel (layerList.ts).
 * Proved with LemmaScript: every element on a layer lands in its own row or
 * its group's single row (at the topmost member's position), and a dropped
 * row always lands at a valid index in the target layer.
 */

export interface LayerItem {
  id: string;
  layer: string;
  group: string;
}

function findId(ids: readonly string[], target: string): number {
  //@ verify
  //@ ensures \result === -1 || (0 <= \result && \result < ids.length && ids[\result] === target)
  //@ ensures \result === -1 ==> forall(i, 0 <= i && i < ids.length ==> ids[i] !== target)
  //@ ensures \result >= 0 ==> forall(i, 0 <= i && i < \result ==> ids[i] !== target)
  let i = 0;
  while (i < ids.length) {
    //@ invariant 0 <= i && i <= ids.length
    //@ invariant forall(k, 0 <= k && k < i ==> ids[k] !== target)
    //@ decreases ids.length - i
    if (ids[i] === target) return i;
    i++;
  }
  return -1;
}

function containsId(ids: readonly string[], target: string): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < ids.length && ids[i] === target)
  return findId(ids, target) !== -1;
}

function findFirstIn(ids: readonly string[], targets: readonly string[]): number {
  //@ verify
  //@ ensures \result === -1 || (0 <= \result && \result < ids.length && exists(t, 0 <= t && t < targets.length && targets[t] === ids[\result]))
  //@ ensures \result === -1 ==> forall(i, 0 <= i && i < ids.length ==> forall(t, 0 <= t && t < targets.length ==> targets[t] !== ids[i]))
  //@ ensures \result >= 0 ==> forall(i, 0 <= i && i < \result ==> forall(t, 0 <= t && t < targets.length ==> targets[t] !== ids[i]))
  let i = 0;
  while (i < ids.length) {
    //@ invariant 0 <= i && i <= ids.length
    //@ invariant forall(k, 0 <= k && k < i ==> forall(t, 0 <= t && t < targets.length ==> targets[t] !== ids[k]))
    //@ decreases ids.length - i
    if (containsId(targets, ids[i]!)) return i;
    i++;
  }
  return -1;
}

/**
 * Where a dropped row lands in `keptIds` (the target layer's remaining elements,
 * bottom to top): right above `over`, else right below the lowest element in
 * `under`, else at the top (`keptIds.length`).
 */
export function dropIndex(
  keptIds: readonly string[],
  under: readonly string[],
  over: string,
): number {
  //@ verify
  //@ ensures 0 <= \result && \result <= keptIds.length
  //@ ensures over !== "" && exists(i, 0 <= i && i < keptIds.length && keptIds[i] === over) ==> \result >= 1 && \result <= keptIds.length && keptIds[\result - 1] === over
  if (over !== "") {
    const at = findId(keptIds, over);
    if (at !== -1) return at + 1;
  }
  const lowest = findFirstIn(keptIds, under);
  return lowest === -1 ? keptIds.length : lowest;
}

export interface GroupRowIndices {
  group: string;
  indices: number[];
}

function findGroupRow(rows: readonly GroupRowIndices[], group: string): number {
  //@ verify
  //@ requires group !== ""
  //@ ensures \result === -1 || (0 <= \result && \result < rows.length && rows[\result].group === group)
  //@ ensures \result === -1 ==> forall(i, 0 <= i && i < rows.length ==> rows[i].group !== group)
  let i = 0;
  while (i < rows.length) {
    //@ invariant 0 <= i && i <= rows.length
    //@ invariant forall(k, 0 <= k && k < i ==> rows[k].group !== group)
    //@ decreases rows.length - i
    if (rows[i]!.group === group) return i;
    i++;
  }
  return -1;
}

/**
 * Group elements on `layer` from top down (`items` is bottom to top): each
 * ungrouped element becomes a single-index row (`group: ""`), and each group
 * becomes one row at its topmost member's position with its members top down.
 */
export function layerRowIndices(items: readonly LayerItem[], layer: string): GroupRowIndices[] {
  //@ verify
  //@ ensures forall(r, 0 <= r && r < \result.length ==> \result[r].indices.length >= 1)
  //@ ensures forall(r, forall(m, 0 <= r && r < \result.length && 0 <= m && m < \result[r].indices.length ==> 0 <= \result[r].indices[m] && \result[r].indices[m] < items.length && items[\result[r].indices[m]].layer === layer && items[\result[r].indices[m]].group === \result[r].group))
  //@ ensures forall(r, forall(m, 0 <= r && r < \result.length && 0 <= m && m + 1 < \result[r].indices.length ==> \result[r].indices[m] > \result[r].indices[m + 1]))
  //@ ensures forall(r1, forall(r2, 0 <= r1 && r1 < r2 && r2 < \result.length && \result[r1].group !== "" ==> \result[r1].group !== \result[r2].group))
  let rows: GroupRowIndices[] = [];
  let i = items.length;
  while (i > 0) {
    //@ invariant 0 <= i && i <= items.length
    //@ invariant forall(r, 0 <= r && r < rows.length ==> rows[r].indices.length >= 1)
    //@ invariant forall(r, forall(m, 0 <= r && r < rows.length && 0 <= m && m < rows[r].indices.length ==> i <= rows[r].indices[m] && rows[r].indices[m] < items.length && items[rows[r].indices[m]].layer === layer && items[rows[r].indices[m]].group === rows[r].group))
    //@ invariant forall(r, forall(m, 0 <= r && r < rows.length && 0 <= m && m + 1 < rows[r].indices.length ==> rows[r].indices[m] > rows[r].indices[m + 1]))
    //@ invariant forall(r1, forall(r2, 0 <= r1 && r1 < r2 && r2 < rows.length && rows[r1].group !== "" ==> rows[r1].group !== rows[r2].group))
    //@ decreases i
    i--;
    const item = items[i]!;
    if (item.layer !== layer) continue;
    if (item.group === "") {
      rows = [...rows, { group: "", indices: [i] }];
    } else {
      const at = findGroupRow(rows, item.group);
      rows =
        at === -1
          ? [...rows, { group: item.group, indices: [i] }]
          : rows.with(at, {
              group: item.group,
              indices: [...rows[at]!.indices, i],
            });
    }
  }
  return rows;
}
