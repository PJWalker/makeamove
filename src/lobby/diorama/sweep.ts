/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cross, Solid, unit } from "./solid";
import { add, dot, scale, sub } from "./vec";
import type { Vec3 } from "./vec";

/** One point on a branch or rope: where, and how thick there. */
export interface Knot {
  at: Vec3;
  radius: number;
}

/** Catmull-Rom's weights for the four knots about a stretch, `t` along it. */
const weights = (t: number) =>
  [
    0.5 * (-t + 2 * t * t - t ** 3),
    0.5 * (2 - 5 * t * t + 3 * t ** 3),
    0.5 * (t + 4 * t * t - 3 * t ** 3),
    0.5 * (t ** 3 - t * t),
  ] as const;

/** A smooth curve through `points`, `steps` to each stretch. */
export function smoothed(points: readonly Knot[], steps: number): Knot[] {
  const last = points.length - 1;
  const out: Knot[] = [];
  for (let index = 0; index < last; index++) {
    for (let step = 0; step < steps; step++) {
      let at: Vec3 = [0, 0, 0];
      let radius = 0;
      for (const [near, weight] of weights(step / steps).entries()) {
        const knot = points[Math.max(0, Math.min(last, index + near - 1))]!;
        at = add(at, scale(knot.at, weight));
        radius += knot.radius * weight;
      }
      out.push({ at, radius: Math.max(0.001, radius) });
    }
  }
  return [...out, points[last]!];
}

/**
 * A tube along `path`, closed at its ends. `section` scales its radius at an
 * angle round it and how far along it is (0 to 1), for ribs and flares.
 */
export function swept(
  path: readonly Knot[],
  {
    around = 7,
    section = () => 1,
  }: { around?: number; section?: (angle: number, along: number) => number } = {},
) {
  const positions: number[] = [];
  const indices: number[] = [];
  const last = path.length - 1;
  let side: Vec3 = [1, 0, 0];
  for (const [index, { at, radius }] of path.entries()) {
    const way = unit(sub(path[Math.min(last, index + 1)]!.at, path[Math.max(0, index - 1)]!.at));
    if (Math.abs(dot(side, way)) > 0.95) side = [0, 0, 1];
    side = unit(sub(side, scale(way, dot(side, way))));
    const other = cross(way, side);
    for (let j = 0; j < around; j++) {
      const angle = (j / around) * Math.PI * 2;
      const out = radius * section(angle, index / last);
      positions.push(
        ...add(at, add(scale(side, Math.cos(angle) * out), scale(other, Math.sin(angle) * out))),
      );
    }
  }
  for (let ring = 0; ring < last; ring++) {
    for (let j = 0; j < around; j++) {
      const [a, b] = [ring * around + j, ring * around + ((j + 1) % around)];
      indices.push(a, b, b + around, a, b + around, a + around);
    }
  }
  for (let j = 1; j < around - 1; j++) {
    const end = last * around;
    indices.push(0, j + 1, j, end, end + j, end + j + 1);
  }
  return new Solid(positions, { indices }).computeNormals();
}
