/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Container3D, Geometry3D, Mesh3D } from "@pixi/3d";
import type { BaseMaterial3D, PointLight, SpotLight } from "@pixi/3d";
import { composed, cross, merged, turnedAbout, unit } from "./solid";
import type { Solid } from "./solid";
import { FINISHES } from "./surfaces";
import type { Finish } from "./surfaces";
import type { Vec3 } from "./vec";

export { FINISHES } from "./surfaces";
export type { Finish } from "./surfaces";
export type { Vec3 } from "./vec";

export interface Land {
  /** How high the ground is at a point. */
  height: (x: number, z: number) => number;
  /** The colour at a point, and how steeply the ground there faces up (1 for flat). */
  colour: (at: Vec3, up: number) => Vec3;
  /** How far the sheet reaches: across, and from near to far. */
  width?: number;
  near?: number;
  far?: number;
  /** The size of a facet. */
  step?: number;
  /** What the ground is like to the light: bare earth, or snow. */
  finish?: Finish;
}

export type FlickerKind = "burst" | "flame" | "flash" | "steady";

export interface LightOptions {
  strength?: number;
  reach?: number;
  period?: number;
  kind?: FlickerKind;
  piece?: Container3D | Piece | undefined;
}

export interface SpotLightOptions extends LightOptions {
  /** Angle from the cone's axis to its edge, in degrees (under 90 to cast shadows). */
  coneAngle?: number;
  /** Softness of the cone's edge, from 0 to 1. */
  penumbra?: number;
  /** Bulb radius, in world units. */
  radius?: number;
  /** Whether the spot light casts shadows. */
  castShadow?: boolean;
  /** Depth bias and normal bias when casting shadows. */
  shadow?: { bias?: number; normalBias?: number };
}

export interface DioramaHost {
  readonly random: () => number;
  readonly materials: Materials;
  land: Land | undefined;
  gazeTarget: Vec3 | undefined;
  adopt: <T extends BaseMaterial3D>(material: T) => T;
  roll: (below: number) => number;
  between: (low: number, high: number) => number;
  pick: <T>(options: readonly T[]) => T;
  pointLight: (at: Vec3, colour: Vec3, options?: LightOptions) => PointLight;
  spotLight: (at: Vec3, colour: Vec3, options?: SpotLightOptions) => SpotLight;
  onPose: (motion: (seconds: number) => void) => void;
}

/*
 * What a diorama's pieces are made of: simple solids (solids.ts), each
 * painted one flat colour and placed, then merged into a few meshes per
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
  /** What the surface of a lit solid is like; matte if not said. */
  finish?: Finish;
}

/** Moves a solid into place. */
export function placed(solid: Solid, { at, turn, size }: Place = {}) {
  const scale: Vec3 = typeof size === "number" ? [size, size, size] : (size ?? [1, 1, 1]);
  return solid.transform(composed(at ?? [0, 0, 0], turn ?? [0, 0, 0], scale));
}

/** One channel of an sRGB colour, in linear light. */
const toLinear = (channel: number) =>
  channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** A colour as linear RGB, from a CSS hex colour (#rgb or #rrggbb). */
export function linear(hex: string): Vec3 {
  const digits = hex.replace("#", "");
  const full = digits.length === 3 ? digits.replaceAll(/./g, "$&$&") : digits;
  const value = Number.parseInt(full, 16);
  return [
    toLinear(((value >> 16) & 255) / 255),
    toLinear(((value >> 8) & 255) / 255),
    toLinear((value & 255) / 255),
  ];
}

/** One channel of a colour from its hue, as CSS's hsl() works it out. */
function hueChannel(low: number, high: number, hue: number) {
  const turn = hue - Math.floor(hue);
  if (turn < 1 / 6) return low + (high - low) * 6 * turn;
  if (turn < 1 / 2) return high;
  if (turn < 2 / 3) return low + (high - low) * 6 * (2 / 3 - turn);
  return low;
}

/** A colour from its hue, saturation and lightness (each 0 to 1, as CSS's hsl()), taken as linear light. */
export function hsl(hue: number, saturation: number, lightness: number): Vec3 {
  const high =
    lightness <= 0.5
      ? lightness * (1 + saturation)
      : lightness + saturation - lightness * saturation;
  const low = 2 * lightness - high;
  return [
    hueChannel(low, high, hue + 1 / 3),
    hueChannel(low, high, hue),
    hueChannel(low, high, hue - 1 / 3),
  ];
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

/**
 * A colour, or one that varies over a solid by position (in the piece's own
 * space), or "own" for a solid that comes with its colours already.
 */
export type Paint = Vec3 | "own" | ((at: Vec3) => Vec3);

/**
 * Readies a solid to be merged with others: painted, and with faceted
 * normals if it's `faceted`, smooth ones otherwise.
 */
function ready(solid: Solid, colour: Paint, faceted: boolean): Solid {
  if (colour === "own") return solid;
  // Weld shared corners so the normals are smooth across them.
  const shaped = faceted ? solid.unindexed().computeNormals() : solid.welded().computeNormals();
  return shaped.paint(typeof colour === "function" ? colour : () => colour);
}

/** What a diorama's solids are made of: a lit material for each finish, and the rest. */
export interface Materials extends Record<Finish, BaseMaterial3D> {
  /** Things that shine by their own light. */
  glow: BaseMaterial3D;
  /** Clear, glowing crystal, its facets catching the light. */
  crystal: BaseMaterial3D;
  /** Light that adds to what's behind it: shafts, sparks, haze. */
  additive: BaseMaterial3D;
}
export type Batch = keyof Materials;
/** Batches that are solid enough to cast and catch shadows. */
export const SHADOWED: ReadonlySet<Batch> = new Set(FINISHES);

/** The geometry to draw `solids` as one indexed mesh, each corner's colour opaque. */
export function geometryOf(solids: readonly Solid[]) {
  const whole = merged(solids);
  const rgb = whole.colours ?? new Float32Array(whole.count * 3).fill(1);
  const colors = new Float32Array(whole.count * 4);
  for (let index = 0; index < whole.count; index++) {
    colors.set(rgb.subarray(index * 3, index * 3 + 3), index * 4);
    colors[index * 4 + 3] = 1;
  }
  return new Geometry3D({
    positions: whole.positions,
    normals: whole.normals ?? new Float32Array(whole.count * 3),
    colors,
    ...(whole.indices ? { indices: whole.indices } : {}),
  });
}

/**
 * One cut-out in a diorama. Its solids are gathered by what they're made of
 * and merged into one mesh each when the piece is finished.
 */
export class Piece {
  /** Turns about the piece's foot, to pop it up or fold it away. */
  readonly hinge = new Container3D();
  /** Where the piece's own motion (swaying, breathing) is put. */
  readonly body = new Container3D();
  private readonly batches = new Map<Batch, Solid[]>();
  private readonly parts: Piece[] = [];
  /** Whether this piece moves on its own during pose() and must keep its own meshes. */
  animated = false;
  private hasExtras = false;

  /** The diorama it stands in. */
  readonly diorama: DioramaHost;
  /** Whether it's part of the ground. */
  readonly ground: boolean;
  readonly materials: Materials;

  constructor(
    diorama: DioramaHost,
    at: Vec3,
    { ground = false, materials = diorama.materials } = {},
  ) {
    this.diorama = diorama;
    this.ground = ground;
    this.materials = materials;
    this.hinge.position.set(...at);
    this.hinge.addChild(this.body);
  }

  /** Marks this piece as animated so its meshes stay attached to its own body. */
  moving() {
    this.animated = true;
    return this;
  }

  /**
   * Paint for something growing out of the ground: the ground's own colour
   * where it meets it, turning to `paint` by `rise` above. Points are the
   * piece's own, which stands upright where it's put.
   */
  rooted(paint: Vec3 | ((at: Vec3) => Vec3), rise: number) {
    const own = (at: Vec3) => (typeof paint === "function" ? paint(at) : paint);
    const { land } = this.diorama;
    if (!land) return own;
    const { x, y, z } = this.hinge.position;
    return (at: Vec3) => {
      const world: Vec3 = [x + at[0], y + at[1], z + at[2]];
      const above = world[1] - land.height(world[0], world[2]);
      const t = Math.min(1, Math.max(0, above / rise));
      return blend(land.colour(world, 1), own(at), t * t * (3 - 2 * t));
    };
  }

  /** Adds a lit solid, of the finish its place says. */
  solid(solid: Solid, colour: Paint, place?: Place) {
    return this.batch(
      place?.finish ?? "matte",
      ready(placed(solid, place), colour, place?.faceted ?? false),
    );
  }

  /** Adds a solid that glows with its own light. */
  glow(solid: Solid, colour: Paint, place?: Place) {
    return this.batch("glow", ready(placed(solid, place), colour, false));
  }

  /** Adds a crystal, glowing from within, each of its facets catching the light differently. */
  crystal(solid: Solid, colour: Paint, place?: Place) {
    return this.batch("crystal", ready(placed(solid, place), colour, true));
  }

  /** Adds a sheen of light laid over what's behind it. */
  sheen(solid: Solid, colour: Paint, place?: Place) {
    return this.batch("additive", ready(placed(solid, place), colour, false));
  }

  private batch(kind: Batch, solid: Solid) {
    const batch = this.batches.get(kind);
    if (batch) batch.push(solid);
    else this.batches.set(kind, [solid]);
    return this;
  }

  /** A part that moves on its own (a cape, a flame, a head), placed in this piece's body. */
  part(at: Vec3 = [0, 0, 0], materials?: Partial<Materials>): Piece {
    const part = new Piece(this.diorama, at, {
      materials: materials ? { ...this.materials, ...materials } : this.materials,
    });
    this.body.addChild(part.hinge);
    this.parts.push(part);
    return part;
  }

  /** Adds something already made, such as a light. */
  add(object: Container3D) {
    this.hasExtras = true;
    this.body.addChild(object);
    return this;
  }

  /**
   * Collects this piece's static solids into `into` (in world space) if it doesn't
   * animate and uses the diorama's shared materials; otherwise builds its own meshes.
   * Returns true if the piece's own hinge container is now empty and can be pruned.
   */
  collectStatic(into: Map<Batch, Solid[]>): boolean {
    if (!this.animated && this.materials === this.diorama.materials) {
      const { x: px, y: py, z: pz } = this.hinge.position;
      const { x: rx, y: ry, z: rz } = this.body.rotation;
      const { x: sx, y: sy, z: sz } = this.body.scale;
      const isIdentity =
        px === 0 &&
        py === 0 &&
        pz === 0 &&
        rx === 0 &&
        ry === 0 &&
        rz === 0 &&
        sx === 1 &&
        sy === 1 &&
        sz === 1;
      const matrix = isIdentity ? undefined : composed([px, py, pz], [rx, ry, rz], [sx, sy, sz]);
      for (const [kind, solids] of this.batches) {
        let target = into.get(kind);
        if (!target) {
          target = [];
          into.set(kind, target);
        }
        for (const solid of solids) {
          if (matrix) solid.transform(matrix);
          target.push(solid);
        }
      }
      this.batches.clear();
      for (const part of this.parts) part.finish();
      return this.parts.length === 0 && !this.hasExtras;
    }
    this.finish();
    return false;
  }

  /** Merges the solids into meshes. */
  finish() {
    for (const [kind, solids] of this.batches) {
      const shadows = SHADOWED.has(kind);
      this.body.addChild(
        new Mesh3D({
          geometry: geometryOf(solids),
          material: this.materials[kind],
          castShadow: shadows,
          receiveShadow: shadows,
        }),
      );
    }
    this.batches.clear();
    for (const part of this.parts) part.finish();
  }
}

/** Stretches a solid made standing along y, centred, so it reaches from `from` to `to`. */
export function spanning(make: (length: number) => Solid, from: Vec3, to: Vec3) {
  const direction: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...direction);
  const along = unit(direction);
  const solid = make(length);
  const axis = cross([0, 1, 0], along);
  if (Math.hypot(...axis) > 1e-9)
    solid.transform(turnedAbout(unit(axis), Math.acos(Math.max(-1, Math.min(1, along[1])))));
  else if (along[1] < 0) solid.rotateZ(Math.PI);
  return solid.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
}
