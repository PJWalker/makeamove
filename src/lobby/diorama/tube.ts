/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cross, Solid, transformed, turnedAbout, unit } from "./solid";
import type { Vec3 } from "./vec";
import { add, scale, sub } from "./vec";

/*
 * A smooth line through points (a centripetal Catmull-Rom spline, as
 * three.js draws them), measured along its length, and a tube swept along
 * it, its rings kept from twisting as the line bends.
 */

/** How finely the line is measured, to place points along it by distance. */
const MEASURES = 200;

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** One axis of a Catmull-Rom segment through `x1` and `x2`, at `t`, its knots spaced `[dt0, dt1, dt2]`. */
function segment([x0, x1, x2, x3]: number[], [dt0, dt1, dt2]: number[], t: number) {
  const [a, b, c, d] = [x0!, x1!, x2!, x3!];
  const [s0, s1, s2] = [dt0!, dt1!, dt2!];
  const t1 = ((b - a) / s0 - (c - a) / (s0 + s1) + (c - b) / s1) * s1;
  const t2 = ((c - b) / s1 - (d - b) / (s1 + s2) + (d - c) / s2) * s1;
  const c2 = -3 * b + 3 * c - 2 * t1 - t2;
  const c3 = 2 * b - 2 * c + t1 + t2;
  return b + t1 * t + c2 * t * t + c3 * t * t * t;
}

export class Spline {
  private readonly points: readonly Vec3[];
  private readonly lengths: number[];

  constructor(points: readonly Vec3[]) {
    if (points.length < 2) throw new RangeError("A spline needs two points or more.");
    this.points = points;
    this.lengths = [0];
    let previous = this.pointOn(0);
    for (let step = 1; step <= MEASURES; step++) {
      const next = this.pointOn(step / MEASURES);
      this.lengths.push((this.lengths.at(-1) ?? 0) + distance(previous, next));
      previous = next;
    }
  }

  /** How long it is. */
  get length() {
    return this.lengths.at(-1) ?? 0;
  }

  /** The point `t` of the way through its points (not its length). */
  private pointOn(t: number): Vec3 {
    const { points } = this;
    const last = points.length - 1;
    let index = Math.floor(last * t);
    let weight = last * t - index;
    if (index >= last) {
      index = last - 1;
      weight = 1;
    }
    const p1 = points[index]!;
    const p2 = points[index + 1]!;
    // Past either end, the line runs on as straight as its last stretch.
    const p0 = index > 0 ? points[index - 1]! : sub(scale(p1, 2), p2);
    const p3 = index + 2 <= last ? points[index + 2]! : sub(scale(p2, 2), p1);
    let dt1 = distance(p1, p2) ** 0.5;
    let dt0 = distance(p0, p1) ** 0.5;
    let dt2 = distance(p2, p3) ** 0.5;
    if (dt1 < 1e-4) dt1 = 1;
    if (dt0 < 1e-4) dt0 = dt1;
    if (dt2 < 1e-4) dt2 = dt1;
    const knots = [dt0, dt1, dt2];
    const along = (axis: 0 | 1 | 2) =>
      segment([p0[axis], p1[axis], p2[axis], p3[axis]], knots, weight);
    return [along(0), along(1), along(2)];
  }

  /** How far through its points the point `u` of the way along its length is. */
  private byLength(u: number) {
    const { lengths } = this;
    const wanted = u * this.length;
    let [low, high] = [0, lengths.length - 1];
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((lengths[middle] ?? 0) < wanted) low = middle + 1;
      else high = middle;
    }
    const index = Math.max(0, low - 1);
    const [before, after] = [lengths[index] ?? 0, lengths[index + 1] ?? 0];
    const into = after > before ? (wanted - before) / (after - before) : 0;
    return Math.min(1, (index + into) / (lengths.length - 1));
  }

  /** The point `u` of the way along it. */
  pointAt(u: number): Vec3 {
    return this.pointOn(this.byLength(u));
  }

  /** Which way it runs `u` of the way along it. */
  tangentAt(u: number): Vec3 {
    const t = this.byLength(u);
    const [before, after] = [
      this.pointOn(Math.max(0, t - 1e-4)),
      this.pointOn(Math.min(1, t + 1e-4)),
    ];
    return unit([after[0] - before[0], after[1] - before[1], after[2] - before[2]]);
  }
}

/** A tube of `radius` along `spline`, `segments` rings of `around` corners, each ring turning no more than the line does. */
export function tube(spline: Spline, { segments = 64, radius = 1, around = 8 } = {}) {
  const tangents = Array.from({ length: segments + 1 }, (_, index) =>
    spline.tangentAt(index / segments),
  );
  const first = tangents[0]!;
  // Start the rings square to whichever axis the line runs least along.
  const [x, y, z] = [Math.abs(first[0]), Math.abs(first[1]), Math.abs(first[2])];
  let axis: Vec3 = [1, 0, 0];
  if (y <= Math.min(x, z)) axis = [0, 1, 0];
  if (z <= Math.min(x, y)) axis = [0, 0, 1];
  let normal = cross(first, unit(cross(first, axis)));
  const positions: number[] = [];
  const normals: number[] = [];
  for (let index = 0; index <= segments; index++) {
    const tangent = tangents[index]!;
    if (index > 0) {
      const previous = tangents[index - 1]!;
      const turn = cross(previous, tangent);
      if (Math.hypot(...turn) > Number.EPSILON) {
        const angle = Math.acos(
          Math.min(
            1,
            Math.max(
              -1,
              previous[0] * tangent[0] + previous[1] * tangent[1] + previous[2] * tangent[2],
            ),
          ),
        );
        normal = transformed(turnedAbout(unit(turn), angle), normal);
      }
    }
    const binormal = cross(tangent, normal);
    const centre = spline.pointAt(index / segments);
    for (let corner = 0; corner <= around; corner++) {
      const angle = (corner / around) * Math.PI * 2;
      const out = unit(add(scale(normal, -Math.cos(angle)), scale(binormal, Math.sin(angle))));
      normals.push(...out);
      positions.push(
        centre[0] + radius * out[0],
        centre[1] + radius * out[1],
        centre[2] + radius * out[2],
      );
    }
  }
  const indices: number[] = [];
  const row = around + 1;
  for (let j = 1; j <= segments; j++) {
    for (let i = 1; i <= around; i++) {
      const a = row * (j - 1) + (i - 1);
      const b = row * j + (i - 1);
      const c = row * j + i;
      const d = row * (j - 1) + i;
      indices.push(a, b, d, b, c, d);
    }
  }
  return new Solid(positions, { indices, normals });
}
