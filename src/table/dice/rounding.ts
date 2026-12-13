/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Vector3 } from "@pixi/3d";
import runner from "quickhull3d";

/*
 * Dice with their edges and corners rounded off. A rounded solid is the sharp
 * one shrunk by the rounding's radius with a ball of that radius rolled over
 * it, so its faces stay where the sharp one's are, and labels and physics can
 * keep using the sharp solid.
 */

/** Triangles, three corners each, with the way the surface faces at every corner. */
export interface Surface {
  positions: Float32Array;
  normals: Float32Array;
}

/** How close two points, or a point and a plane, must be to count as touching. */
const NEAR = 1e-4;
const ON_PLANE = 1e-6;
/** How many directions the rounded corners are drawn from, over the whole sphere. */
const CORNER_DIRECTIONS = 512;
/** The largest turn, in radians, between steps across a rounded edge. */
const EDGE_STEP = Math.PI / 24;
/** Steps around each rounded corner of a chip's rim, and around the chip. */
const RIM_STEPS = 6;
const AROUND = 48;

/** Directions spread evenly over the sphere, for the rounded corners. */
function sphereDirections(count: number) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - (2 * (index + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    return new Vector3(Math.cos(golden * index) * ring, y, Math.sin(golden * index) * ring);
  });
}

/** Directions sweeping from `from` to `to`, a step for every few degrees of the turn between them. */
function arc(from: Vector3, to: Vector3) {
  const angle = from.angleTo(to);
  const steps = Math.ceil(angle / EDGE_STEP);
  return Array.from({ length: steps - 1 }, (_, step) => {
    const t = (step + 1) / steps;
    const a = Math.sin((1 - t) * angle) / Math.sin(angle);
    const b = Math.sin(t * angle) / Math.sin(angle);
    return from.clone().multiplyScalar(a).addScaledVector(to, b);
  });
}

/** The distinct corners among `points`. */
function distinct(points: Vector3[]) {
  const corners: Vector3[] = [];
  for (const v of points) if (!corners.some((w) => w.distanceTo(v) < NEAR)) corners.push(v);
  return corners;
}

/** The triangulated convex hull of `facing`'s points, each shaded by the direction it maps to. */
function hullSurface(facing: [point: Vector3, direction: Vector3][]): Surface {
  // quickhull3d: the hull's triangles, as indices into the points, anticlockwise seen from outside.
  const faces = runner(facing.map(([point]) => point.toArray()));
  const positions = new Float32Array(faces.length * 9);
  const normals = new Float32Array(faces.length * 9);
  let offset = 0;
  for (const face of faces) {
    for (const index of face) {
      const [point, direction] = facing[index]!;
      point.toArray(positions, offset);
      direction.toArray(normals, offset);
      offset += 3;
    }
  }
  return { positions, normals };
}

/**
 * A convex solid whose faces all sit the same distance from its centre, as
 * the dice's do, with its edges rounded to `radius`. `sharp` is its
 * triangles' corners; `faces` are its faces' outward normals.
 */
export function roundedSolid(sharp: Vector3[], faces: Vector3[], radius: number): Surface {
  const corners = distinct(sharp);
  const inradius = Math.min(
    ...faces.map((normal) => Math.max(...corners.map((v) => v.dot(normal)))),
  );
  const shrunk = corners.map((v) => v.clone().multiplyScalar((inradius - radius) / inradius));
  const reach = (normal: Vector3) => Math.max(...shrunk.map((v) => v.dot(normal)));
  const touches = (v: Vector3, normal: Vector3) => v.dot(normal) > reach(normal) - ON_PLANE;
  // Two faces meet at an edge where they share two corners.
  const edges = faces.flatMap((a, i) =>
    faces
      .slice(i + 1)
      .flatMap((b) =>
        shrunk.filter((v) => touches(v, a) && touches(v, b)).length >= 2 ? arc(a, b) : [],
      ),
  );
  /** Each point on the surface, and the way it faces: the direction from its corner's ball. */
  const facing: [Vector3, Vector3][] = [];
  for (const direction of [...faces, ...edges, ...sphereDirections(CORNER_DIRECTIONS)]) {
    for (const corner of shrunk) {
      if (touches(corner, direction))
        facing.push([corner.clone().addScaledVector(direction, radius), direction]);
    }
  }
  return hullSurface(facing);
}

/**
 * The surface swept by turning `profile` (radius from the Z axis, height
 * along it, and the way it faces in that plane) once round the Z axis.
 */
function lathe(profile: { r: number; z: number; nr: number; nz: number }[]): Surface {
  const positions: number[] = [];
  const normals: number[] = [];
  const at = (step: number, { r, z, nr, nz }: (typeof profile)[number]) => {
    const a = (step * 2 * Math.PI) / AROUND;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    positions.push(r * cos, r * sin, z);
    normals.push(nr * cos, nr * sin, nz);
  };
  for (let step = 0; step < AROUND; step++) {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [p, q] = [profile[k]!, profile[k + 1]!];
      // Anticlockwise seen from outside, with the profile running from −Z to +Z.
      for (const [s, point] of [
        [step, p],
        [step + 1, p],
        [step + 1, q],
        [step, p],
        [step + 1, q],
        [step, q],
      ] as const)
        at(s, point);
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}

/** `parts` one after another. */
function join(...parts: Float32Array[]) {
  const all = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return all;
}

/**
 * A disc `thickness` thick, its edges rounded to `rounding`, facing ±Z: its
 * rim, and its two flat faces.
 */
export function roundedDisc(radius: number, thickness: number, rounding: number) {
  const half = thickness / 2;
  const inner = radius - rounding;
  const corner = (centreZ: number, from: number, to: number) =>
    Array.from({ length: RIM_STEPS + 1 }, (_, step) => {
      const angle = from + ((to - from) * step) / RIM_STEPS;
      const [nr, nz] = [Math.cos(angle), Math.sin(angle)];
      return { r: inner + rounding * nr, z: centreZ + rounding * nz, nr, nz };
    });
  const rim = lathe([
    ...corner(-half + rounding, -Math.PI / 2, 0),
    ...corner(half - rounding, 0, Math.PI / 2),
  ]);
  const back = lathe([
    { r: 0, z: -half, nr: 0, nz: -1 },
    { r: inner, z: -half, nr: 0, nz: -1 },
  ]);
  const front = lathe([
    { r: inner, z: half, nr: 0, nz: 1 },
    { r: 0, z: half, nr: 0, nz: 1 },
  ]);
  return {
    rim,
    faces: {
      positions: join(front.positions, back.positions),
      normals: join(front.normals, back.normals),
    },
  };
}
