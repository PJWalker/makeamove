/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid, unit } from "./solid";
import { add, scale, sub } from "./vec";
import type { Vec3 } from "./vec";

/*
 * Polyhedra pushed out onto a sphere, laid out corner for corner as three.js
 * lays out its geometries of the same names: faceted gems and rocks, or,
 * with their faces cut finer, geodesic spheres.
 */

/** The point `t` of the way from `a` to `b`. */
const lerp = (a: Vec3, b: Vec3, t: number) => add(a, scale(sub(b, a), t));

/** A polyhedron of `corners` and `faces` pushed out onto a sphere of `radius`, each face cut `detail` times. */
function polyhedron(
  corners: readonly Vec3[],
  faces: readonly number[],
  { radius = 1, detail = 0 }: PolyhedronOptions,
) {
  const corner = (index: number) => corners[index] ?? [0, 0, 0];
  const positions: number[] = [];
  const cols = detail + 1;
  for (let face = 0; face < faces.length; face += 3) {
    const [a, b, c] = [corner(faces[face]!), corner(faces[face + 1]!), corner(faces[face + 2]!)];
    const rows: Vec3[][] = [];
    for (let i = 0; i <= cols; i++) {
      const [aj, bj] = [lerp(a, c, i / cols), lerp(b, c, i / cols)];
      const steps = cols - i;
      rows.push(
        Array.from({ length: steps + 1 }, (_, j) =>
          j === 0 && i === cols ? aj : lerp(aj, bj, j / Math.max(steps, 1)),
        ),
      );
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < 2 * (cols - i) - 1; j++) {
        const k = Math.floor(j / 2);
        const triangle =
          j % 2 === 0
            ? [rows[i]![k + 1]!, rows[i + 1]![k]!, rows[i]![k]!]
            : [rows[i]![k + 1]!, rows[i + 1]![k + 1]!, rows[i + 1]![k]!];
        for (const point of triangle) positions.push(...scale(unit(point), radius));
      }
    }
  }
  const solid = new Solid(positions);
  if (detail === 0) return solid.computeNormals();
  const normals: number[] = [];
  for (let index = 0; index < solid.count; index++) normals.push(...unit(solid.at(index)));
  solid.normals = Float32Array.from(normals);
  return solid;
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON = {
  corners: [
    [-1, GOLDEN, 0],
    [1, GOLDEN, 0],
    [-1, -GOLDEN, 0],
    [1, -GOLDEN, 0],
    [0, -1, GOLDEN],
    [0, 1, GOLDEN],
    [0, -1, -GOLDEN],
    [0, 1, -GOLDEN],
    [GOLDEN, 0, -1],
    [GOLDEN, 0, 1],
    [-GOLDEN, 0, -1],
    [-GOLDEN, 0, 1],
  ] satisfies Vec3[],
  faces: [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1,
    8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ],
};
const OCTAHEDRON = {
  corners: [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] satisfies Vec3[],
  faces: [0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2],
};

export interface PolyhedronOptions {
  radius?: number;
  detail?: number;
}

/** An icosahedron, or a geodesic sphere if `detail` cuts its faces. */
export const icosahedron = (options: PolyhedronOptions = {}) =>
  polyhedron(ICOSAHEDRON.corners, ICOSAHEDRON.faces, options);

/** An octahedron, or rounder if `detail` cuts its faces. */
export const octahedron = (options: PolyhedronOptions = {}) =>
  polyhedron(OCTAHEDRON.corners, OCTAHEDRON.faces, options);
