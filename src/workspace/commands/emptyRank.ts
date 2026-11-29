//@ backend dafny
/*
 * Pure empty-query action ranking for the command palette (commands/search.ts).
 * Proved with LemmaScript: result length never exceeds max(0, limit), all
 * returned indices are valid, and non-recent non-mine items are excluded
 * unless `everything` is true.
 */

export interface RankableItem {
  key: string;
  mine: boolean;
}

function hasKey(keys: readonly string[], key: string): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < keys.length && keys[i] === key)
  let i = 0;
  while (i < keys.length) {
    //@ invariant 0 <= i && i <= keys.length
    //@ invariant forall(k, 0 <= k && k < i ==> keys[k] !== key)
    //@ decreases keys.length - i
    if (keys[i] === key) return true;
    i++;
  }
  return false;
}

export interface EmptyRankInput {
  items: readonly RankableItem[];
  recent: readonly string[];
  limit: number;
  everything: boolean;
}

/** Indices into `items` for an empty query: recent first, then mine, then others (if `everything`). */
export function emptyQueryOrder(input: EmptyRankInput): number[] {
  //@ verify
  //@ ensures \result.length <= Math.max(0, input.limit)
  //@ ensures forall(i, 0 <= i && i < \result.length ==> 0 <= \result[i] && \result[i] < input.items.length)
  //@ ensures !input.everything ==> forall(i, 0 <= i && i < \result.length ==> input.items[\result[i]].mine || exists(r, 0 <= r && r < input.recent.length && input.recent[r] === input.items[\result[i]].key))
  const cap = Math.max(0, input.limit);
  let out: number[] = [];
  let r = 0;
  while (r < input.recent.length) {
    //@ invariant 0 <= r && r <= input.recent.length
    //@ invariant forall(k, 0 <= k && k < out.length ==> 0 <= out[k] && out[k] < input.items.length && exists(q, 0 <= q && q < input.recent.length && input.recent[q] === input.items[out[k]].key))
    //@ decreases input.recent.length - r
    const key = input.recent[r]!;
    let j = 0;
    while (j < input.items.length) {
      //@ invariant 0 <= j && j <= input.items.length
      //@ invariant forall(k, 0 <= k && k < out.length ==> 0 <= out[k] && out[k] < input.items.length && exists(q, 0 <= q && q < input.recent.length && input.recent[q] === input.items[out[k]].key))
      //@ decreases input.items.length - j
      if (input.items[j]!.key === key) out = [...out, j];
      j++;
    }
    r++;
  }
  let m = 0;
  while (m < input.items.length) {
    //@ invariant 0 <= m && m <= input.items.length
    //@ invariant forall(k, 0 <= k && k < out.length ==> 0 <= out[k] && out[k] < input.items.length && (input.items[out[k]].mine || exists(q, 0 <= q && q < input.recent.length && input.recent[q] === input.items[out[k]].key)))
    //@ decreases input.items.length - m
    const item = input.items[m]!;
    if (item.mine && !hasKey(input.recent, item.key)) out = [...out, m];
    m++;
  }
  if (input.everything) {
    let o = 0;
    while (o < input.items.length) {
      //@ invariant 0 <= o && o <= input.items.length
      //@ invariant forall(k, 0 <= k && k < out.length ==> 0 <= out[k] && out[k] < input.items.length)
      //@ decreases input.items.length - o
      const item = input.items[o]!;
      if (!item.mine && !hasKey(input.recent, item.key)) out = [...out, o];
      o++;
    }
  }
  return out.length > cap ? out.slice(0, cap) : out;
}
