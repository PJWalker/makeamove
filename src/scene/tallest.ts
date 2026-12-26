//@ backend dafny
/*
 * How high the ground gets anywhere near each sample of a height map, so the
 * shaders that draw raised ground (render/reliefFilter.ts,
 * render/lamps/groundHeights.ts) can pass over places with nothing tall
 * enough to matter, rather than look at every one.
 *
 * Proved with LemmaScript: each spread is at least as high as the sample and
 * both its neighbours. Chaining spreads takes in everything between, which is
 * tested.
 */

/** The highest of each sample and those `step` before and after it. */
export default function spread(heights: number[], step: number): number[] {
  //@ verify
  //@ requires step > 0
  //@ ensures \result.length === heights.length
  //@ ensures forall(i: nat, i < heights.length ==> \result[i] >= heights[i])
  //@ ensures forall(i: nat, i < heights.length && i >= step ==> \result[i] >= heights[i - step])
  //@ ensures forall(i: nat, i + step < heights.length ==> \result[i] >= heights[i + step])
  const out: number[] = [];
  let index = 0;
  while (index < heights.length) {
    //@ invariant 0 <= index && index <= heights.length && out.length === index
    //@ invariant forall(i: nat, i < index ==> out[i] >= heights[i])
    //@ invariant forall(i: nat, i < index && i >= step ==> out[i] >= heights[i - step])
    //@ invariant forall(i: nat, i < index && i + step < heights.length ==> out[i] >= heights[i + step])
    //@ decreases heights.length - index
    let tallest = heights[index]!;
    if (index >= step && heights[index - step]! > tallest) tallest = heights[index - step]!;
    if (index + step < heights.length && heights[index + step]! > tallest)
      tallest = heights[index + step]!;
    out.push(tallest);
    index++;
  }
  return out;
}
