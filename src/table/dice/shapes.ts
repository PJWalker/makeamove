/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Quaternion, Vector3 } from "@pixi/3d";
import { discHull } from "./physics";
import { roundedDisc, roundedSolid } from "./rounding";
import type { DieHull } from "./physics";
import type { Surface } from "./rounding";
import type { DieLook } from "./types";

/*
 * The solids the dice are made of: their surfaces, the hull the physics rolls,
 * and how their faces are numbered.
 */

/** A die's canvas, in CSS px; dice are drawn at SCALE px per unit. */
export const SLOT = 64;
export const SCALE = 24;
/** A chip's radius and thickness, in units. */
const CHIP_RADIUS = 0.95;
const CHIP_THICKNESS = 0.22;
/** How far the edges of dice and chips are rounded off, in units. */
const DIE_ROUNDING = 0.09;
const CHIP_ROUNDING = 0.06;

const Z = new Vector3(0, 0, 1);
const Y = new Vector3(0, 1, 0);

/** A sharp solid: its triangles' corners, three by three, anticlockwise seen from outside. */
type Triangles = Vector3[];

export interface Face {
  centre: Vector3;
  normal: Vector3;
  size: number;
  /** How its label is turned on the die: the first face's reads upright at rest. */
  labelRotation: Quaternion;
}

export interface Shape {
  /** The solid as drawn, its edges rounded; the faces, labels and hull are the sharp solid's. */
  surface: Surface;
  faces: Face[];
  hull: DieHull;
  /** The pose that turns the first face to the viewer, its label upright. */
  rest: Quaternion;
}

/** A cube `size` across, its faces +X, −X, +Y, −Y, +Z, −Z, each two triangles. */
function cube(size: number): Triangles {
  const half = size / 2;
  // Each face: the axes across and up it and the one it faces, and which way each runs.
  const sides = [
    ["z", "y", "x", -1, -1, 1],
    ["z", "y", "x", 1, -1, -1],
    ["x", "z", "y", 1, 1, 1],
    ["x", "z", "y", 1, -1, -1],
    ["x", "y", "z", 1, -1, 1],
    ["x", "y", "z", -1, -1, -1],
  ] as const;
  return sides.flatMap(([across, up, out, acrossSign, upSign, outSign]) => {
    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].map(([a, b]) => {
      const corner = new Vector3();
      corner[across] = a! * half * acrossSign;
      corner[up] = b! * half * upSign;
      corner[out] = half * outSign;
      return corner;
    });
    return [0, 2, 1, 2, 3, 1].map((index) => corners[index]!.clone());
  });
}

/** A solid whose corners, `vertices`, sit `radius` from its centre; `indices` are its triangles. */
function polyhedron(vertices: number[], indices: number[], radius: number): Triangles {
  const corner = (index: number) =>
    new Vector3()
      .fromArray(vertices, index * 3)
      .normalize()
      .multiplyScalar(radius);
  const triangles: Triangles = [];
  for (let offset = 0; offset < indices.length; offset += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(indices[offset + k]!));
    // Each face starts at its second corner, as its numbering has always assumed.
    triangles.push(b!, c!, a!);
  }
  return triangles;
}

const PHI = (1 + Math.sqrt(5)) / 2;

function tetrahedron(radius: number) {
  return polyhedron(
    [1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1],
    [2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1],
    radius,
  );
}

function octahedron(radius: number) {
  return polyhedron(
    [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1],
    [0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2],
    radius,
  );
}

function dodecahedron(radius: number) {
  const r = 1 / PHI;
  const t = PHI;
  return polyhedron(
    // (±1, ±1, ±1), (0, ±1/φ, ±φ), (±1/φ, ±φ, 0), (±φ, 0, ±1/φ)
    [
      -1,
      -1,
      -1,
      -1,
      -1,
      1,
      -1,
      1,
      -1,
      -1,
      1,
      1,
      1,
      -1,
      -1,
      1,
      -1,
      1,
      1,
      1,
      -1,
      1,
      1,
      1,
      0,
      -r,
      -t,
      0,
      -r,
      t,
      0,
      r,
      -t,
      0,
      r,
      t,
      -r,
      -t,
      0,
      -r,
      t,
      0,
      r,
      -t,
      0,
      r,
      t,
      0,
      -t,
      0,
      -r,
      t,
      0,
      -r,
      -t,
      0,
      r,
      t,
      0,
      r,
    ],
    [
      3, 11, 7, 3, 7, 15, 3, 15, 13, 7, 19, 17, 7, 17, 6, 7, 6, 15, 17, 4, 8, 17, 8, 10, 17, 10, 6,
      8, 0, 16, 8, 16, 2, 8, 2, 10, 0, 12, 1, 0, 1, 18, 0, 18, 16, 6, 10, 2, 6, 2, 13, 6, 13, 15, 2,
      16, 18, 2, 18, 3, 2, 3, 13, 18, 1, 9, 18, 9, 11, 18, 11, 3, 4, 14, 12, 4, 12, 0, 4, 0, 8, 11,
      9, 5, 11, 5, 19, 11, 19, 7, 19, 5, 14, 19, 14, 4, 19, 4, 17, 1, 12, 14, 1, 14, 5, 1, 5, 9,
    ],
    radius,
  );
}

function icosahedron(radius: number) {
  const t = PHI;
  return polyhedron(
    [
      -1,
      t,
      0,
      1,
      t,
      0,
      -1,
      -t,
      0,
      1,
      -t,
      0,
      0,
      -1,
      t,
      0,
      1,
      t,
      0,
      -1,
      -t,
      0,
      1,
      -t,
      t,
      0,
      -1,
      t,
      0,
      1,
      -t,
      0,
      -1,
      -t,
      0,
      1,
    ],
    [
      0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1,
      8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
    ],
    radius,
  );
}

/** A d10: ten kites, which stay flat when the poles stand this far above the zig-zag rim. */
function trapezohedron(): Triangles {
  const c = Math.cos(Math.PI / 5);
  const pole = 1.15;
  const rim = pole / (1 + (2 * c) / (1 - c));
  const top = new Vector3(0, pole, 0);
  const bottom = new Vector3(0, -pole, 0);
  const zigzag = Array.from({ length: 10 }, (_, index) => {
    const a = (index * Math.PI) / 5;
    return new Vector3(Math.cos(a), index % 2 ? -rim : rim, Math.sin(a));
  });
  const triangles: Triangles = [];
  for (let k = 0; k < 10; k += 2) {
    const at = (index: number) => zigzag[(k + index) % 10]!;
    const [up, down, nextUp, nextDown] = [at(0), at(1), at(2), at(3)];
    for (const [a, b, c] of [
      [top, up, down],
      [top, down, nextUp],
      [bottom, down, nextUp],
      [bottom, nextUp, nextDown],
    ] as const) {
      const normal = b.clone().subtract(a).cross(c.clone().subtract(a));
      const outward = normal.dot(a.clone().add(b).add(c)) > 0;
      triangles.push(...(outward ? [a, b, c] : [a, c, b]).map((v) => v.clone()));
    }
  }
  return triangles;
}

interface Plane {
  normal: Vector3;
  points: Vector3[];
}

/** Groups the triangles of a convex solid into its faces. */
function planesOf(triangles: Triangles): Plane[] {
  const planes: Plane[] = [];
  for (let offset = 0; offset < triangles.length; offset += 3) {
    const [a, b, c] = [triangles[offset]!, triangles[offset + 1]!, triangles[offset + 2]!];
    const normal = b.clone().subtract(a).cross(c.clone().subtract(a)).normalize();
    let index = planes.findIndex((plane) => plane.normal.distanceTo(normal) < 1e-4);
    if (index < 0) index = planes.push({ normal, points: [] }) - 1;
    const { points } = planes[index]!;
    for (const v of [a, b, c]) if (!points.some((p) => p.distanceTo(v) < 1e-4)) points.push(v);
  }
  return planes;
}

const centreOf = (points: Vector3[]) =>
  points.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(points.length);

/** The physics hull of a solid's faces: their corners in order around each, as the solver wants them. */
function hullOf(planes: Plane[]): DieHull {
  const vertices: Vector3[] = [];
  const faces = planes.map(({ normal, points }) => {
    const centre = centreOf(points);
    const inverse = new Quaternion().setFromUnitVectors(Z, normal).inverse();
    const angle = (v: Vector3) => {
      const local = v.clone().subtract(centre).applyQuaternion(inverse);
      return Math.atan2(local.y, local.x);
    };
    return [...points]
      .sort((a, b) => angle(a) - angle(b))
      .map((v) => {
        const index = vertices.findIndex((w) => w.distanceTo(v) < 1e-4);
        return index === -1 ? vertices.push(v) - 1 : index;
      });
  });
  return { vertices: vertices.map((v) => v.toArray()), faces };
}

function trianglesFor(solid: number): Triangles {
  if (solid === 4) return tetrahedron(1.15);
  if (solid === 6) return cube(1.3);
  if (solid === 8) return octahedron(1.2);
  if (solid === 10) return trapezohedron();
  if (solid === 12) return dodecahedron(1.1);
  return icosahedron(1.15);
}

const shapes = new Map<number, Shape>();
/** The solid of a d4, d6, d8, d10, d12 or d20 (looks.ts draws any other as a chip). */
export function shapeFor(solid: number): Shape {
  const known = shapes.get(solid);
  if (known) return known;
  const corners = trianglesFor(solid);
  // Every die fills the same share of its slot (each solid is centred on the origin).
  const scale = 28 / (SCALE * Math.max(...corners.map((v) => v.magnitude())));
  for (const v of corners) v.multiplyScalar(scale);
  const planes = planesOf(corners);
  const first = planes[0]!;
  const firstCentre = centreOf(first.points);
  const rest = new Quaternion().setFromUnitVectors(first.normal, Z);
  // A cube sits square; the rest stand on a corner.
  if (solid !== 6) {
    // On a regular face every corner is as far as the others: the first of them wins.
    const far = first.points.reduce((best, v) =>
      v.distanceTo(firstCentre) > best.distanceTo(firstCentre) + 1e-4 ? v : best,
    );
    const tip = far.clone().subtract(firstCentre).applyQuaternion(rest);
    rest.premultiply(new Quaternion().setFromAxisAngle(Z, Math.PI / 2 - Math.atan2(tip.y, tip.x)));
  }
  const faces = planes.map(({ normal, points }, index): Face => {
    const centre = centreOf(points);
    const radius = Math.min(...points.map((p) => p.distanceTo(centre)));
    return {
      centre,
      normal,
      size: radius * Math.cos(Math.PI / points.length) * 1.65,
      labelRotation:
        index === 0 ? rest.clone().inverse() : new Quaternion().setFromUnitVectors(Z, normal),
    };
  });
  const shape: Shape = {
    surface: roundedSolid(
      corners,
      planes.map((plane) => plane.normal),
      DIE_ROUNDING,
    ),
    faces,
    hull: {
      ...hullOf(planes),
      labelUps: faces.map((face) => Y.clone().applyQuaternion(face.labelRotation).toArray()),
      faceUp: solid === 4,
    },
    rest,
  };
  shapes.set(solid, shape);
  return shape;
}

/** Which of a die's labels a face of it shows, when its first face shows label `first`: they count on round the die. */
export const labelOnFace = (first: number, face: number, sides: number) => (first + face) % sides;

/**
 * The label the first of `faces` (their outward normals) shows, so the face
 * `rotation` turns most towards the viewer shows label `shown` of `sides`.
 */
export function firstLabelFor(
  faces: readonly Vector3[],
  { sides, shown }: Pick<DieLook, "shown" | "sides">,
  rotation: Quaternion,
) {
  const towards = faces.map((normal) => normal.clone().applyQuaternion(rotation).z);
  const top = towards.indexOf(Math.max(...towards));
  return (((shown - top) % sides) + sides) % sides;
}

let chip: ReturnType<typeof roundedDisc> | undefined;
/** A chip: a flat disc, its faces towards and away from the viewer. */
export function chipShape() {
  chip ??= roundedDisc(CHIP_RADIUS, CHIP_THICKNESS, CHIP_ROUNDING);
  return chip;
}
/** A chip's faces: towards the viewer, then away. A chip of more sides than these flicks through them as it rolls. */
export const CHIP_FACES = [Z, Z.clone().negate()];
export const CHIP_LABEL_SIZE = CHIP_RADIUS * 1.3;
export const CHIP_FACE_OFFSET = CHIP_THICKNESS / 2 + 0.003;

export const chipHull = discHull(CHIP_RADIUS, CHIP_THICKNESS);
// Both labels read upright with the chip unturned; the back's is flipped about Y.
chipHull.labelUps = chipHull.faces.map(() => Y.toArray());
