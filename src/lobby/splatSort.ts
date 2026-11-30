/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Matrix4 } from "three";
import { MOTION, SPREAD, STRIDE } from "./splat";

/*
 * Orders a cloud's splats (splat.ts) back to front for a camera, with a
 * counting sort on their depths. A splat that moves on the GPU is sorted by
 * where it spends its time on average rather than where it starts, so smoke
 * that has risen above a wall isn't drawn behind it. A splat that stays
 * where it is, and lies wholly outside the camera's view, is left out; and
 * so is a share of the still strokes, spread evenly, when fewer are asked for.
 */

/** How far a splat rises, on average over its motion. */
const RISE = new Map<number, number>([
  [MOTION.flame, 0.17],
  [MOTION.drift, 0.2],
  [MOTION.smoke, 0.9],
]);

/** Motions that keep a splat where it is, near enough, and at its size or a little more. */
const STAYS = new Set<number>([MOTION.still, MOTION.idle, MOTION.seethe, MOTION.twinkle]);
/**
 * How far out, in standard deviations, a staying splat can reach on screen,
 * allowing for a glow's wider quad and a seething splat's swelling; and how
 * much further, in metres, for its own small motion and the eye's between sorts.
 */
const REACH = 3.2;
const MARGIN = 0.15;

/**
 * How far each splat reaches from its centre, in metres, or -1 for one that
 * moves too much to be left out.
 */
function reaches(data: Float32Array) {
  const count = data.length / STRIDE;
  const reach = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    const row = index * STRIDE;
    const stays = STAYS.has(data[row + 16] ?? -1) && data[row + 17] === 0;
    // The covariance's trace bounds its largest variance.
    const trace = (data[row + 3] ?? 0) + (data[row + 6] ?? 0) + (data[row + 8] ?? 0);
    reach[index] = stays ? Math.sqrt(trace) * REACH + MARGIN : -1;
  }
  return reach;
}

/** The six planes of a view-projection matrix's frustum, each a unit normal and an offset (four numbers), facing in. */
function frustumPlanes({ elements: m }: Matrix4) {
  const planes = new Float64Array(24);
  for (let plane = 0; plane < 6; plane++) {
    const axis = Math.floor(plane / 2);
    const sign = plane % 2 === 0 ? 1 : -1;
    for (let column = 0; column < 4; column++) {
      planes[plane * 4 + column] = (m[3 + column * 4] ?? 0) + sign * (m[axis + column * 4] ?? 0);
    }
    const length =
      Math.hypot(planes[plane * 4] ?? 0, planes[plane * 4 + 1] ?? 0, planes[plane * 4 + 2] ?? 0) ||
      1;
    for (let column = 0; column < 4; column++)
      planes[plane * 4 + column] = (planes[plane * 4 + column] ?? 0) / length;
  }
  return planes;
}

/** Where each splat is sorted from: three numbers per splat. */
function sortCentres(data: Float32Array) {
  const count = data.length / STRIDE;
  const centres = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) {
    const row = index * STRIDE;
    centres[index * 3] = data[row] ?? 0;
    centres[index * 3 + 1] = (data[row + 1] ?? 0) + (RISE.get(data[row + 16] ?? 0) ?? 0);
    centres[index * 3 + 2] = data[row + 2] ?? 0;
  }
  return centres;
}

/**
 * A sorter for a packed cloud: given a camera's view matrix and its
 * view-projection, the indices of the splats it may see, furthest first,
 * and how many there are; only `stillShare` of the still strokes are kept.
 */
function splatSorter(data: Float32Array) {
  const centres = sortCentres(data);
  const reach = reaches(data);
  const count = centres.length / 3;
  /** Where each still stroke falls in the order they're left out in, from 0 to 1; 2 for any other splat. */
  const rank = Float32Array.from({ length: count }, (_, index) =>
    data[index * STRIDE + 16] === MOTION.still && data[index * STRIDE + 19] === 0
      ? (index * SPREAD) % 1
      : 2,
  );
  const order = new Float32Array(count);
  const depths = new Float32Array(count);
  const buckets = new Uint16Array(count);
  const starts = new Uint32Array(65_536);
  let planes = new Float64Array(24);
  let share = 1;
  /** Whether a splat that stays where it is lies wholly outside the view, or is a still stroke left out. */
  const outside = (index: number) => {
    const ranked = rank[index] ?? 2;
    if (ranked < 2 && ranked >= share) return true;
    const radius = reach[index] ?? -1;
    if (radius < 0) return false;
    const [x = 0, y = 0, z = 0] = centres.subarray(index * 3, index * 3 + 3);
    for (let plane = 0; plane < 24; plane += 4) {
      const [a = 0, b = 0, c = 0, d = 0] = planes.subarray(plane, plane + 4);
      if (a * x + b * y + c * z + d < -radius) return true;
    }
    return false;
  };
  return (view: Matrix4, seen: Matrix4, stillShare: number) => {
    share = stillShare;
    const { elements } = view;
    const [ex, ey, ez, ew] = [elements[2], elements[6], elements[10], elements[14]];
    planes = frustumPlanes(seen);
    let near = -Infinity;
    let far = Infinity;
    for (let index = 0; index < count; index++) {
      const at = index * 3;
      // One left out is sorted as nearer than anything, then cut off the end.
      const depth = outside(index)
        ? Infinity
        : ex * (centres[at] ?? 0) + ey * (centres[at + 1] ?? 0) + ez * (centres[at + 2] ?? 0) + ew;
      depths[index] = depth;
      if (depth === Infinity) continue;
      if (depth > near) near = depth;
      if (depth < far) far = depth;
    }
    const step = 65_535 / (near - far || 1);
    starts.fill(0);
    let shown = 0;
    for (let index = 0; index < count; index++) {
      const depth = depths[index] ?? 0;
      const bucket =
        depth === Infinity ? 65_535 : Math.min(65_534, Math.floor((depth - far) * step));
      buckets[index] = bucket;
      starts[bucket] = (starts[bucket] ?? 0) + 1;
      if (depth !== Infinity) shown++;
    }
    let total = 0;
    for (let bucket = 0; bucket < starts.length; bucket++) {
      const size = starts[bucket] ?? 0;
      starts[bucket] = total;
      total += size;
    }
    for (let index = 0; index < count; index++) {
      const bucket = buckets[index] ?? 0;
      const place = starts[bucket] ?? 0;
      starts[bucket] = place + 1;
      order[place] = index;
    }
    return { order, shown };
  };
}

export default splatSorter;
