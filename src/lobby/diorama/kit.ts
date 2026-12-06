/* eslint-disable @typescript-eslint/no-magic-numbers */
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BufferAttribute,
  Color,
  Euler,
  Group,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from "three/webgpu";
import type { BufferGeometry, Material, Object3D } from "three/webgpu";
import type { Diorama } from "./diorama";
import type { Vec3 } from "./vec";

export type { Vec3 } from "./vec";

/*
 * What a diorama's pieces are made of: simple solids (three's geometries),
 * each painted one flat colour and placed, then merged into a few meshes per
 * piece. A piece is one cut-out of the diorama (a tree, a rock, a wall, a
 * member of the party) standing on a hinge at its foot, so it can pop up
 * when the scene opens and fold flat when it closes, as a pop-up book's do.
 */

/**
 * Where a solid goes in its piece: where, turned how (radians about x, y, z),
 * and stretched how; and whether it's `faceted`, showing each face as a flat
 * plane, like cut stone, rather than shading smoothly over them.
 */
export interface Place {
  at?: Vec3;
  turn?: Vec3;
  size?: Vec3 | number;
  faceted?: boolean;
}

const scratch = { matrix: new Matrix4(), quaternion: new Quaternion(), euler: new Euler() };

/** Moves a geometry into place. */
export function placed(geometry: BufferGeometry, { at, turn, size }: Place = {}) {
  const scale: Vec3 = typeof size === "number" ? [size, size, size] : (size ?? [1, 1, 1]);
  scratch.euler.set(...(turn ?? [0, 0, 0]));
  scratch.quaternion.setFromEuler(scratch.euler);
  scratch.matrix.compose(
    new Vector3(...(at ?? [0, 0, 0])),
    scratch.quaternion,
    new Vector3(...scale),
  );
  return geometry.applyMatrix4(scratch.matrix);
}

/** A colour as linear RGB, from a CSS hex colour. */
export function linear(hex: string): Vec3 {
  const { r, g, b } = new Color(hex);
  return [r, g, b];
}

/** A colour lightened (amount above 0) or darkened (below), keeping its hue. */
export function shade(colour: Vec3, amount: number): Vec3 {
  const factor = 2 ** amount;
  return [colour[0] * factor, colour[1] * factor, colour[2] * factor];
}

/** Mixes two colours. */
export function blend(from: Vec3, to: Vec3, amount: number): Vec3 {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ];
}

/** Paints every vertex of a geometry `colour`, or the colour `colourAt` gives its position. */
function painted(geometry: BufferGeometry, colour: Exclude<Paint, "own">) {
  const position = geometry.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  const at = new Vector3();
  for (let index = 0; index < position.count; index++) {
    const [r, g, b] =
      typeof colour === "function" ? colour(at.fromBufferAttribute(position, index)) : colour;
    colours.set([r, g, b], index * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colours, 3));
  return geometry;
}

/**
 * Readies a geometry to be merged with others: no uv, not indexed, painted,
 * and with faceted normals if it's `faceted`, smooth ones otherwise.
 */
function ready(geometry: BufferGeometry, colour: Paint, faceted: boolean): BufferGeometry {
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("uv1");
  let shaped = geometry;
  if (!faceted && colour !== "own") {
    // Weld shared corners so the normals are smooth across them.
    shaped.deleteAttribute("normal");
    shaped = mergeVertices(shaped);
    shaped.computeVertexNormals();
  }
  const loose = shaped.index ? shaped.toNonIndexed() : shaped;
  if (faceted) loose.computeVertexNormals();
  return colour === "own" ? loose : painted(loose, colour);
}

export interface Materials {
  /** Lit solids. */
  cel: Material;
  /** Things that shine by their own light. */
  glow: Material;
  /** Light that adds to what's behind it: shafts, sparks, haze. */
  additive: Material;
}

/**
 * A colour, or one that varies over a solid by position (in the piece's own
 * space), or "own" for a solid that comes with its colours already.
 */
export type Paint = Vec3 | "own" | ((at: Vector3) => Vec3);

/** One mesh of `geometries`, all of `material`, casting and catching shadows if `shadows`. */
function merged(geometries: readonly BufferGeometry[], material: Material, shadows: boolean) {
  const geometry = mergeGeometries([...geometries]);
  for (const each of geometries) each.dispose();
  geometry.computeBoundingSphere();
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

/**
 * One cut-out in a diorama. Its solids are gathered by what they're made of
 * and merged into one mesh each when the piece is finished.
 */
export class Piece {
  /** Turns about the piece's foot, to pop it up or fold it away. */
  readonly hinge = new Group();
  /** Where the piece's own motion (swaying, breathing) is put. */
  readonly body = new Group();
  private readonly solids: BufferGeometry[] = [];
  private readonly glows: BufferGeometry[] = [];
  private readonly sheens: BufferGeometry[] = [];
  private readonly parts: Piece[] = [];

  /** The diorama it stands in. */
  readonly diorama: Diorama;
  /** Whether it's part of the ground: it rises and sinks rather than folding. */
  readonly ground: boolean;
  private readonly materials: Materials;

  constructor(diorama: Diorama, at: Vec3, { ground = false, materials = diorama.materials } = {}) {
    this.diorama = diorama;
    this.ground = ground;
    this.materials = materials;
    this.hinge.position.set(...at);
    this.hinge.add(this.body);
  }

  /** Adds a lit solid. */
  solid(geometry: BufferGeometry, colour: Paint, place?: Place) {
    this.solids.push(ready(placed(geometry, place), colour, place?.faceted ?? false));
    return this;
  }

  /** Adds a solid that glows with its own light. */
  glow(geometry: BufferGeometry, colour: Paint, place?: Place) {
    this.glows.push(ready(placed(geometry, place), colour, false));
    return this;
  }

  /** Adds a sheen of light laid over what's behind it. */
  sheen(geometry: BufferGeometry, colour: Paint, place?: Place) {
    this.sheens.push(ready(placed(geometry, place), colour, false));
    return this;
  }

  /** A part that moves on its own (a cape, a flame, a head), placed in this piece's body. */
  part(at: Vec3 = [0, 0, 0]): Piece {
    const part = new Piece(this.diorama, at, { materials: this.materials });
    this.body.add(part.hinge);
    this.parts.push(part);
    return part;
  }

  /** Adds something already made, such as a light. */
  add(object: Object3D) {
    this.body.add(object);
    return this;
  }

  /** Merges the solids into meshes. */
  finish() {
    for (const [geometries, material, shadows] of [
      [this.solids, this.materials.cel, true],
      [this.glows, this.materials.glow, false],
      [this.sheens, this.materials.additive, false],
    ] as const) {
      if (geometries.length > 0) this.body.add(merged(geometries, material, shadows));
    }
    this.solids.length = 0;
    this.glows.length = 0;
    this.sheens.length = 0;
    for (const part of this.parts) part.finish();
  }
}

const UP = new Vector3(0, 1, 0);

/** Stretches a geometry made standing along y, centred, so it reaches from `from` to `to`. */
export function spanning(make: (length: number) => BufferGeometry, from: Vec3, to: Vec3) {
  const start = new Vector3(...from);
  const direction = new Vector3(...to).sub(start);
  const length = direction.length();
  const geometry = make(length);
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, direction.normalize()));
  return geometry.translate(...start.addScaledVector(direction, length / 2).toArray());
}
