/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Vec3 } from "./vec";

/*
 * A solid's triangles, as the diorama builds them before they're drawn:
 * corner positions, optionally shared between triangles by index, with a
 * normal and a linear RGB colour at each corner once they're worked out.
 * Solids are made by the builders in solids.ts, outline.ts and tube.ts,
 * moved into place, painted, and merged into one mesh per material.
 */

/** A 4×4 transform, column after column, as GPUs take them. */
export type Matrix = readonly number[];

/** The transform that scales by `size`, turns by `turn` (radians about x, then y, then z) and moves to `at`. */
export function composed(at: Vec3, turn: Vec3, size: Vec3): Matrix {
  const [x, y, z] = turn;
  const [a, b] = [Math.cos(x), Math.sin(x)];
  const [c, d] = [Math.cos(y), Math.sin(y)];
  const [e, f] = [Math.cos(z), Math.sin(z)];
  // Three.js's "XYZ" Euler order: R = Rx · Ry · Rz.
  const ae = a * e;
  const af = a * f;
  const be = b * e;
  const bf = b * f;
  const rotation = [
    [c * e, af + be * d, bf - ae * d],
    [-c * f, ae - bf * d, be + af * d],
    [d, -b * c, a * c],
  ] as const;
  const [sx, sy, sz] = size;
  const [col0, col1, col2] = rotation;
  return [
    col0[0] * sx,
    col0[1] * sx,
    col0[2] * sx,
    0,
    col1[0] * sy,
    col1[1] * sy,
    col1[2] * sy,
    0,
    col2[0] * sz,
    col2[1] * sz,
    col2[2] * sz,
    0,
    at[0],
    at[1],
    at[2],
    1,
  ];
}

/** The transform that turns by `angle` about the unit `axis`. */
export function turnedAbout(axis: Vec3, angle: number): Matrix {
  const [x, y, z] = axis;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const t = 1 - c;
  return [
    t * x * x + c,
    t * x * y + s * z,
    t * x * z - s * y,
    0,
    t * x * y - s * z,
    t * y * y + c,
    t * y * z + s * x,
    0,
    t * x * z + s * y,
    t * y * z - s * x,
    t * z * z + c,
    0,
    0,
    0,
    0,
    1,
  ];
}

/** `v` made unit length, or left alone if it has none. */
export function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return length > 0 ? [x / length, y / length, z / length] : [x, y, z];
}

/** The cross product of two vectors. */
export const cross = ([ax, ay, az]: Vec3, [bx, by, bz]: Vec3): Vec3 => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];

export class Solid {
  positions: Float32Array;
  indices: Uint32Array | undefined;
  normals: Float32Array | undefined;
  colours: Float32Array | undefined;

  constructor(
    positions: ArrayLike<number>,
    {
      indices,
      normals,
      colours,
    }: {
      indices?: ArrayLike<number>;
      normals?: ArrayLike<number>;
      colours?: ArrayLike<number>;
    } = {},
  ) {
    this.positions = Float32Array.from(positions);
    this.indices = indices ? Uint32Array.from(indices) : undefined;
    this.normals = normals ? Float32Array.from(normals) : undefined;
    this.colours = colours ? Float32Array.from(colours) : undefined;
  }

  /** How many corners it has. */
  get count() {
    return this.positions.length / 3;
  }

  /** Where corner `index` is. */
  at(index: number): Vec3 {
    const { positions } = this;
    return [
      positions[index * 3] ?? 0,
      positions[index * 3 + 1] ?? 0,
      positions[index * 3 + 2] ?? 0,
    ];
  }

  /** Moves corner `index` to `to`. */
  put(index: number, to: Vec3) {
    this.positions.set(to, index * 3);
  }

  /** Moves every corner to where `move` says, given where it is and which it is. */
  moved(move: (at: Vec3, index: number) => Vec3) {
    const { positions } = this;
    for (let index = 0; index < this.count; index++) {
      const at = index * 3;
      positions.set(move([positions[at]!, positions[at + 1]!, positions[at + 2]!], index), at);
    }
    return this;
  }

  /** The normal at corner `index`. */
  normalAt(index: number): Vec3 {
    const { normals } = this;
    if (!normals) return [0, 1, 0];
    return [normals[index * 3] ?? 0, normals[index * 3 + 1] ?? 0, normals[index * 3 + 2] ?? 0];
  }

  /** Moves every corner by `matrix`, turning the normals with it. */
  transform(matrix: Matrix) {
    const m = Float64Array.from(matrix);
    const { positions, normals } = this;
    for (let at = 0; at < positions.length; at += 3) {
      const [x, y, z] = [positions[at]!, positions[at + 1]!, positions[at + 2]!];
      positions[at] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
      positions[at + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
      positions[at + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
    }
    if (!normals) return this;
    // Columns scaled by their squared length is the inverse transpose for rotation and scale.
    const n = Float64Array.from(m);
    for (const column of [0, 4, 8]) {
      const squared = m[column]! ** 2 + m[column + 1]! ** 2 + m[column + 2]! ** 2 || 1;
      for (let row = 0; row < 3; row++) n[column + row] = m[column + row]! / squared;
    }
    for (let at = 0; at < normals.length; at += 3) {
      const [x, y, z] = [normals[at]!, normals[at + 1]!, normals[at + 2]!];
      const nx = n[0]! * x + n[4]! * y + n[8]! * z;
      const ny = n[1]! * x + n[5]! * y + n[9]! * z;
      const nz = n[2]! * x + n[6]! * y + n[10]! * z;
      const length = Math.hypot(nx, ny, nz) || 1;
      normals[at] = nx / length;
      normals[at + 1] = ny / length;
      normals[at + 2] = nz / length;
    }
    return this;
  }

  translate(x: number, y: number, z: number) {
    return this.transform(composed([x, y, z], [0, 0, 0], [1, 1, 1]));
  }

  scale(x: number, y: number, z: number) {
    return this.transform(composed([0, 0, 0], [0, 0, 0], [x, y, z]));
  }

  rotateX(angle: number) {
    return this.transform(composed([0, 0, 0], [angle, 0, 0], [1, 1, 1]));
  }

  rotateY(angle: number) {
    return this.transform(composed([0, 0, 0], [0, angle, 0], [1, 1, 1]));
  }

  rotateZ(angle: number) {
    return this.transform(composed([0, 0, 0], [0, 0, angle], [1, 1, 1]));
  }

  /** How many triangles it has. */
  get faces() {
    return (this.indices?.length ?? this.count) / 3;
  }

  /**
   * Works out its normals from its triangles: smooth across corners triangles
   * share, faceted where they don't (as when it isn't indexed).
   */
  computeNormals() {
    const { positions, indices } = this;
    const normals = new Float32Array(positions.length);
    const corner = (face: number, slot: number) =>
      indices ? indices[face * 3 + slot]! : face * 3 + slot;
    for (let face = 0; face < this.faces; face++) {
      const [a, b, c] = [corner(face, 0) * 3, corner(face, 1) * 3, corner(face, 2) * 3];
      const [ex, ey, ez] = [
        positions[c]! - positions[b]!,
        positions[c + 1]! - positions[b + 1]!,
        positions[c + 2]! - positions[b + 2]!,
      ];
      const [fx, fy, fz] = [
        positions[a]! - positions[b]!,
        positions[a + 1]! - positions[b + 1]!,
        positions[a + 2]! - positions[b + 2]!,
      ];
      const [nx, ny, nz] = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
      for (const at of [a, b, c]) {
        normals[at] = normals[at]! + nx;
        normals[at + 1] = normals[at + 1]! + ny;
        normals[at + 2] = normals[at + 2]! + nz;
      }
    }
    for (let at = 0; at < normals.length; at += 3) {
      const length = Math.hypot(normals[at]!, normals[at + 1]!, normals[at + 2]!) || 1;
      normals[at] = normals[at]! / length;
      normals[at + 1] = normals[at + 1]! / length;
      normals[at + 2] = normals[at + 2]! / length;
    }
    this.normals = normals;
    return this;
  }

  /** The same triangles, each with corners of its own. */
  unindexed() {
    const { indices } = this;
    if (!indices) return this;
    const spread = (from: Float32Array | undefined) => {
      if (!from) return undefined;
      const to = new Float32Array(indices.length * 3);
      for (const [at, index] of indices.entries()) {
        const corner = index * 3;
        to[at * 3] = from[corner]!;
        to[at * 3 + 1] = from[corner + 1]!;
        to[at * 3 + 2] = from[corner + 2]!;
      }
      return to;
    };
    const loose = new Solid(spread(this.positions)!);
    loose.normals = spread(this.normals);
    loose.colours = spread(this.colours);
    return loose;
  }

  /** Its corners welded wherever two are in the same place, so they share one normal. */
  welded() {
    const { positions, indices } = this;
    const corners = indices?.length ?? this.count;
    // Corners within a tenth of a millimetre are the same; keyed by place, rounded.
    const seen = new Map<number, Map<number, number>>();
    const places: number[] = [];
    const welds = new Uint32Array(corners);
    for (let at = 0; at < corners; at++) {
      const from = (indices ? indices[at]! : at) * 3;
      const [x, y, z] = [positions[from]!, positions[from + 1]!, positions[from + 2]!];
      const across = Math.round(x * 1e4) * 4_194_304 + Math.round(y * 1e4);
      let column = seen.get(across);
      if (!column) {
        column = new Map();
        seen.set(across, column);
      }
      const deep = Math.round(z * 1e4);
      let shared = column.get(deep);
      if (shared === undefined) {
        shared = places.length / 3;
        column.set(deep, shared);
        places.push(x, y, z);
      }
      welds[at] = shared;
    }
    return new Solid(places, { indices: welds });
  }

  /** Paints every corner the colour `paint` gives for where it is (and which it is). */
  paint(paint: (at: Vec3, index: number) => Vec3) {
    const colours = new Float32Array(this.count * 3);
    for (let index = 0; index < this.count; index++)
      colours.set(paint(this.at(index), index), index * 3);
    this.colours = colours;
    return this;
  }

  clone() {
    const copy = new Solid(this.positions, {
      ...(this.indices ? { indices: this.indices } : {}),
      ...(this.normals ? { normals: this.normals } : {}),
    });
    copy.colours = this.colours ? Float32Array.from(this.colours) : undefined;
    return copy;
  }
}

/** Several solids as one, keeping indices, normals and colours. */
export function merged(solids: readonly Solid[]) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const solid of solids) {
    totalVerts += solid.count;
    totalIndices += solid.indices ? solid.indices.length : solid.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colours = new Float32Array(totalVerts * 3).fill(1);
  const indices = new Uint32Array(totalIndices);
  let vertOffset = 0;
  let indexOffset = 0;
  for (const solid of solids) {
    positions.set(solid.positions, vertOffset * 3);
    if (solid.normals) normals.set(solid.normals, vertOffset * 3);
    if (solid.colours) colours.set(solid.colours, vertOffset * 3);
    if (solid.indices) {
      for (let i = 0; i < solid.indices.length; i++) {
        indices[indexOffset + i] = solid.indices[i]! + vertOffset;
      }
      indexOffset += solid.indices.length;
    } else {
      for (let i = 0; i < solid.count; i++) {
        indices[indexOffset + i] = vertOffset + i;
      }
      indexOffset += solid.count;
    }
    vertOffset += solid.count;
  }
  const whole = new Solid(positions, { indices, normals });
  whole.colours = colours;
  return whole;
}
