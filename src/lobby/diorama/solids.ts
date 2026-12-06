/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid, unit } from "./solid";
import type { Vec3 } from "./vec";

/*
 * The simple solids a diorama is built of, laid out corner for corner as
 * three.js lays out its geometries of the same names, so a shape tuned
 * there keeps its look: boxes, cylinders and cones standing along y,
 * spheres, polyhedra, tori, and flat planes, discs and rings facing +z.
 */

const TAU = Math.PI * 2;

/** Corner indices for a grid `across` × `down` cells, `first` onwards, two triangles a cell. */
function grid(first: number, [across, down]: readonly [number, number]) {
  const indices: number[] = [];
  const row = across + 1;
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const a = first + x + row * y;
      const b = first + x + row * (y + 1);
      const c = first + x + 1 + row * (y + 1);
      const d = first + x + 1 + row * y;
      indices.push(a, b, d, b, c, d);
    }
  }
  return indices;
}

export interface BoxOptions {
  width?: number;
  height?: number;
  depth?: number;
  widthSegments?: number;
  heightSegments?: number;
  depthSegments?: number;
}

/** A box centred on the origin, each face its own corners. */
export function box({
  width = 1,
  height = 1,
  depth = 1,
  widthSegments = 1,
  heightSegments = 1,
  depthSegments = 1,
}: BoxOptions = {}) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  type Axis = 0 | 1 | 2;
  /** One face: its axes across, down and out, which way across and down run, its size along them, and its cells. */
  const face = (
    [[u, v, w], [uSign, vSign]]: [[Axis, Axis, Axis], [number, number]],
    [across, down, out]: [number, number, number],
    [cellsAcross, cellsDown]: [number, number],
  ) => {
    const first = positions.length / 3;
    for (let y = 0; y <= cellsDown; y++) {
      for (let x = 0; x <= cellsAcross; x++) {
        const corner: [number, number, number] = [0, 0, 0];
        corner[u] = ((x * across) / cellsAcross - across / 2) * uSign;
        corner[v] = ((y * down) / cellsDown - down / 2) * vSign;
        corner[w] = out / 2;
        const normal: [number, number, number] = [0, 0, 0];
        normal[w] = out > 0 ? 1 : -1;
        positions.push(...corner);
        normals.push(...normal);
      }
    }
    indices.push(...grid(first, [cellsAcross, cellsDown]));
  };
  face(
    [
      [2, 1, 0],
      [-1, -1],
    ],
    [depth, height, width],
    [depthSegments, heightSegments],
  );
  face(
    [
      [2, 1, 0],
      [1, -1],
    ],
    [depth, height, -width],
    [depthSegments, heightSegments],
  );
  face(
    [
      [0, 2, 1],
      [1, 1],
    ],
    [width, depth, height],
    [widthSegments, depthSegments],
  );
  face(
    [
      [0, 2, 1],
      [1, -1],
    ],
    [width, depth, -height],
    [widthSegments, depthSegments],
  );
  face(
    [
      [0, 1, 2],
      [1, -1],
    ],
    [width, height, depth],
    [widthSegments, heightSegments],
  );
  face(
    [
      [0, 1, 2],
      [-1, -1],
    ],
    [width, height, -depth],
    [widthSegments, heightSegments],
  );
  return new Solid(positions, { indices, normals });
}

export interface CylinderOptions {
  radiusTop?: number;
  radiusBottom?: number;
  height?: number;
  radialSegments?: number;
  heightSegments?: number;
  openEnded?: boolean;
  thetaStart?: number;
  thetaLength?: number;
}

/** A cylinder (or a cone, where one end's radius is 0) standing along y, centred on the origin. */
export function cylinder({
  radiusTop = 1,
  radiusBottom = 1,
  height = 1,
  radialSegments = 32,
  heightSegments = 1,
  openEnded = false,
  thetaStart = 0,
  thetaLength = TAU,
}: CylinderOptions = {}) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const half = height / 2;
  const slope = (radiusBottom - radiusTop) / height;
  const rows: number[][] = [];
  for (let y = 0; y <= heightSegments; y++) {
    const row: number[] = [];
    const v = y / heightSegments;
    const radius = v * (radiusBottom - radiusTop) + radiusTop;
    for (let x = 0; x <= radialSegments; x++) {
      const theta = (x / radialSegments) * thetaLength + thetaStart;
      const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
      row.push(positions.length / 3);
      positions.push(radius * sin, -v * height + half, radius * cos);
      normals.push(...unit([sin, slope, cos]));
    }
    rows.push(row);
  }
  for (let x = 0; x < radialSegments; x++) {
    for (let y = 0; y < heightSegments; y++) {
      const a = rows[y]![x]!;
      const b = rows[y + 1]![x]!;
      const c = rows[y + 1]![x + 1]!;
      const d = rows[y]![x + 1]!;
      if (radiusTop > 0 || y !== 0) indices.push(a, b, d);
      if (radiusBottom > 0 || y !== heightSegments - 1) indices.push(b, c, d);
    }
  }
  const cap = (top: boolean) => {
    const radius = top ? radiusTop : radiusBottom;
    if (openEnded || radius <= 0) return;
    const sign = top ? 1 : -1;
    const centres = positions.length / 3;
    for (let x = 1; x <= radialSegments; x++) {
      positions.push(0, half * sign, 0);
      normals.push(0, sign, 0);
    }
    const rim = positions.length / 3;
    for (let x = 0; x <= radialSegments; x++) {
      const theta = (x / radialSegments) * thetaLength + thetaStart;
      positions.push(radius * Math.sin(theta), half * sign, radius * Math.cos(theta));
      normals.push(0, sign, 0);
    }
    for (let x = 0; x < radialSegments; x++) {
      const [centre, edge] = [centres + x, rim + x];
      if (top) indices.push(edge, edge + 1, centre);
      else indices.push(edge + 1, edge, centre);
    }
  };
  cap(true);
  cap(false);
  return new Solid(positions, { indices, normals });
}

export interface ConeOptions {
  radius?: number;
  height?: number;
  radialSegments?: number;
  heightSegments?: number;
  openEnded?: boolean;
  thetaStart?: number;
  thetaLength?: number;
}

/** A cone standing along y, its point at the top. */
export function cone({ radius = 1, ...rest }: ConeOptions = {}) {
  return cylinder({ ...rest, radiusTop: 0, radiusBottom: radius });
}

export interface SphereOptions {
  radius?: number;
  widthSegments?: number;
  heightSegments?: number;
  phiStart?: number;
  phiLength?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** A sphere, or a part of one: `phi` runs round it, `theta` down from the top. */
export function sphere({
  radius = 1,
  widthSegments = 32,
  heightSegments = 16,
  phiStart = 0,
  phiLength = TAU,
  thetaStart = 0,
  thetaLength = Math.PI,
}: SphereOptions = {}) {
  const across = Math.max(3, Math.floor(widthSegments));
  const down = Math.max(2, Math.floor(heightSegments));
  const thetaEnd = Math.min(thetaStart + thetaLength, Math.PI);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const rows: number[][] = [];
  for (let y = 0; y <= down; y++) {
    const row: number[] = [];
    const theta = thetaStart + (y / down) * thetaLength;
    for (let x = 0; x <= across; x++) {
      const phi = phiStart + (x / across) * phiLength;
      const corner: Vec3 = [
        -radius * Math.cos(phi) * Math.sin(theta),
        radius * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
      ];
      row.push(positions.length / 3);
      positions.push(...corner);
      normals.push(...unit(corner));
    }
    rows.push(row);
  }
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const a = rows[y]![x + 1]!;
      const b = rows[y]![x]!;
      const c = rows[y + 1]![x]!;
      const d = rows[y + 1]![x + 1]!;
      if (y !== 0 || thetaStart > 0) indices.push(a, b, d);
      if (y !== down - 1 || thetaEnd < Math.PI) indices.push(b, c, d);
    }
  }
  return new Solid(positions, { indices, normals });
}

export interface TorusOptions {
  radius?: number;
  tube?: number;
  radialSegments?: number;
  tubularSegments?: number;
  arc?: number;
}

/** A ring of tube lying in the xy plane, round the origin. */
export function torus({
  radius = 1,
  tube = 0.4,
  radialSegments = 12,
  tubularSegments = 48,
  arc = TAU,
}: TorusOptions = {}) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= radialSegments; j++) {
    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * arc;
      const v = (j / radialSegments) * TAU;
      const corner: Vec3 = [
        (radius + tube * Math.cos(v)) * Math.cos(u),
        (radius + tube * Math.cos(v)) * Math.sin(u),
        tube * Math.sin(v),
      ];
      positions.push(...corner);
      normals.push(
        ...unit([corner[0] - radius * Math.cos(u), corner[1] - radius * Math.sin(u), corner[2]]),
      );
    }
  }
  const row = tubularSegments + 1;
  for (let j = 1; j <= radialSegments; j++) {
    for (let i = 1; i <= tubularSegments; i++) {
      const a = row * j + i - 1;
      const b = row * (j - 1) + i - 1;
      const c = row * (j - 1) + i;
      const d = row * j + i;
      indices.push(a, b, d, b, c, d);
    }
  }
  return new Solid(positions, { indices, normals });
}

export interface PlaneOptions {
  width?: number;
  height?: number;
  widthSegments?: number;
  heightSegments?: number;
}

/** A flat sheet in the xy plane facing +z, centred on the origin. */
export function plane({
  width = 1,
  height = 1,
  widthSegments = 1,
  heightSegments = 1,
}: PlaneOptions = {}) {
  const across = Math.floor(widthSegments);
  const down = Math.floor(heightSegments);
  const positions: number[] = [];
  const normals: number[] = [];
  for (let y = 0; y <= down; y++) {
    for (let x = 0; x <= across; x++) {
      positions.push((x * width) / across - width / 2, -((y * height) / down - height / 2), 0);
      normals.push(0, 0, 1);
    }
  }
  return new Solid(positions, { indices: grid(0, [across, down]), normals });
}

export interface CircleOptions {
  radius?: number;
  segments?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** A flat disc (or a slice of one) in the xy plane facing +z. */
export function circle({
  radius = 1,
  segments = 32,
  thetaStart = 0,
  thetaLength = TAU,
}: CircleOptions = {}) {
  const positions = [0, 0, 0];
  const normals = [0, 0, 1];
  const indices: number[] = [];
  for (let s = 0; s <= segments; s++) {
    const angle = thetaStart + (s / segments) * thetaLength;
    positions.push(radius * Math.cos(angle), radius * Math.sin(angle), 0);
    normals.push(0, 0, 1);
  }
  for (let index = 1; index <= segments; index++) indices.push(index, index + 1, 0);
  return new Solid(positions, { indices, normals });
}

export interface RingOptions {
  innerRadius?: number;
  outerRadius?: number;
  thetaSegments?: number;
  phiSegments?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** A flat ring in the xy plane facing +z. */
export function ring({
  innerRadius = 0.5,
  outerRadius = 1,
  thetaSegments = 32,
  phiSegments = 1,
  thetaStart = 0,
  thetaLength = TAU,
}: RingOptions = {}) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= phiSegments; j++) {
    const radius = innerRadius + (j * (outerRadius - innerRadius)) / phiSegments;
    for (let i = 0; i <= thetaSegments; i++) {
      const angle = thetaStart + (i / thetaSegments) * thetaLength;
      positions.push(radius * Math.cos(angle), radius * Math.sin(angle), 0);
      normals.push(0, 0, 1);
    }
  }
  for (let j = 0; j < phiSegments; j++) {
    for (let i = 0; i < thetaSegments; i++) {
      const segment = i + j * (thetaSegments + 1);
      const [a, b, c, d] = [
        segment,
        segment + thetaSegments + 1,
        segment + thetaSegments + 2,
        segment + 1,
      ];
      indices.push(a, b, d, b, c, d);
    }
  }
  return new Solid(positions, { indices, normals });
}

/**
 * A solid turned on a lathe: the outline `points` (x out from the axis, y
 * along it) swept round the y axis.
 */
export function lathe(
  points: readonly (readonly [number, number])[],
  { segments = 12, phiStart = 0, phiLength = TAU } = {},
) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const phi = phiStart + (i / segments) * phiLength;
    const [sin, cos] = [Math.sin(phi), Math.cos(phi)];
    for (const [x, y] of points) positions.push(x * sin, y, x * cos);
  }
  const count = points.length;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < count - 1; j++) {
      const base = j + i * count;
      const [a, b, c, d] = [base, base + count, base + count + 1, base + 1];
      indices.push(a, b, d, c, d, b);
    }
  }
  return new Solid(positions, { indices }).computeNormals();
}

export interface CapsuleOptions {
  radius?: number;
  length?: number;
  capSegments?: number;
  radialSegments?: number;
}

/** A cylinder with a hemisphere on each end, standing along y; `height` is the straight middle's. */
export function capsule({
  radius = 1,
  length = 1,
  capSegments = 4,
  radialSegments = 8,
}: CapsuleOptions = {}) {
  const profile: [number, number][] = [];
  for (let step = 0; step <= capSegments; step++) {
    const angle = -Math.PI / 2 + (step / capSegments) * (Math.PI / 2);
    profile.push([radius * Math.cos(angle), radius * Math.sin(angle) - length / 2]);
  }
  for (let step = 0; step <= capSegments; step++) {
    const angle = (step / capSegments) * (Math.PI / 2);
    profile.push([radius * Math.cos(angle), radius * Math.sin(angle) + length / 2]);
  }
  return lathe(profile, { segments: radialSegments });
}
