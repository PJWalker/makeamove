/* eslint-disable @typescript-eslint/no-magic-numbers */
import { blend, linear, shade } from "./kit";
import type { DioramaHost, Vec3 } from "./kit";
import { noise2 } from "./noise";
import { cross, Solid, unit } from "./solid";
import { add, dot, scale, sub } from "./vec";

/*
 * Leaves and needles, each a small bent blade. They take the light as the
 * whole mass they belong to would, not each for itself, so a crown reads as
 * one soft form with a broken, leafy edge. Their material shows both sides.
 */

/** Blades gathered into one solid: their corners, and how each takes the light and what colour it is. */
export class Blades {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colours: number[] = [];
  private readonly indices: number[] = [];

  /** A corner; which one it is. */
  corner(at: Vec3, normal: Vec3, colour: Vec3) {
    this.positions.push(...at);
    this.normals.push(...normal);
    this.colours.push(...colour);
    return this.positions.length / 3 - 1;
  }

  face(a: number, b: number, c: number) {
    this.indices.push(a, b, c);
  }

  /** A leaf from `at` along `way` (its full length), `wide` across towards `side`, dished along its middle. */
  leaf(
    { at, way, side, wide }: { at: Vec3; way: Vec3; side: Vec3; wide: number },
    { normal, root, tip }: { normal: Vec3; root: Vec3; tip: Vec3 },
  ) {
    const middle = add(at, scale(way, 0.45));
    const lift = scale(normal, wide * 0.22);
    const half = scale(side, wide / 2);
    const mid = blend(root, tip, 0.5);
    const a = this.corner(at, normal, root);
    const b = this.corner(add(add(middle, half), lift), unit(add(normal, scale(side, 0.35))), mid);
    const c = this.corner(add(sub(middle, half), lift), unit(sub(normal, scale(side, 0.35))), mid);
    const e = this.corner(add(at, way), normal, tip);
    this.face(a, b, e);
    this.face(a, e, c);
  }

  /** A blade through `points`, `wide` at its foot and drawn out to nothing. */
  blade(
    points: readonly Vec3[],
    { side, wide, normal }: { side: Vec3; wide: number; normal: Vec3 },
    colour: (along: number) => Vec3,
  ) {
    const last = points.length - 1;
    let left = -1;
    let right = -1;
    for (const [index, point] of points.entries()) {
      const along = index / last;
      const half = scale(side, (wide / 2) * (1 - along ** 1.6));
      if (index === last) {
        this.face(left, right, this.corner(point, normal, colour(1)));
        return;
      }
      const a = this.corner(sub(point, half), normal, colour(along));
      const b = this.corner(add(point, half), normal, colour(along));
      if (index > 0) {
        this.face(left, right, b);
        this.face(left, b, a);
      }
      [left, right] = [a, b];
    }
  }

  solid() {
    return new Solid(this.positions, {
      indices: this.indices,
      normals: this.normals,
      colours: this.colours,
    });
  }
}

/** A direction at random, evenly over the sphere. */
export function anyWay(d: DioramaHost): Vec3 {
  const y = d.between(-1, 1);
  const angle = d.between(0, Math.PI * 2);
  const flat = Math.sqrt(1 - y * y);
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
}

/** A direction square to `way`. */
export const squareTo = (way: Vec3): Vec3 =>
  unit(cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

export interface Leafage {
  at: Vec3;
  radius: Vec3;
  /** How many sprigs, of three leaves each. */
  sprigs: number;
  /** How long a leaf is, and how wide for its length. */
  leaf: number;
  slim?: number;
  /** How much the leaves hang (0 to 1). */
  hang?: number;
  colour: Vec3;
  /** What the light catches: the tips and crown of the mass. */
  lit: Vec3;
}

const DEEP = linear("#0c1a1c");

/**
 * A bough's mass of leaves: sprigs all over a lumpy cushion, thick over its
 * top and ragged at its edge, dark within and beneath and pale at its crown.
 */
export function leafage(
  d: DioramaHost,
  { at, radius, sprigs, leaf, slim = 0.5, hang = 0.35, colour, lit }: Leafage,
) {
  const blades = new Blades();
  const seed = d.roll(9999);
  const lump = (way: Vec3) =>
    0.72 + 0.5 * noise2(way[0] * 2.2 + way[1] * 1.4 + 9, way[2] * 2.2 - way[1] * 1.7 + 9, seed);
  for (let index = 0; index < sprigs; index++) {
    // Leaves crowd the outside, where the light is, and thin out beneath.
    const way = anyWay(d);
    if (way[1] < -0.35 && d.random() < 0.6) continue;
    const depth = 1 - d.random() ** 2.4 * 0.55;
    const reach = lump(way) * depth;
    const foot = add(at, [
      way[0] * radius[0] * reach,
      way[1] * radius[1] * reach * (way[1] < 0 ? 0.55 : 1),
      way[2] * radius[2] * reach,
    ]);
    const normal = unit([way[0] / radius[0], way[1] / radius[1] + 0.35, way[2] / radius[2]]);
    const turned = unit(add(add(scale(way, 0.75), scale(anyWay(d), 0.85)), [0, -hang, 0]));
    const flat = unit(cross(turned, add(normal, scale(anyWay(d), 0.7))));
    // Sun on the crown, shade in the clefts and beneath.
    const light = Math.max(0, way[1] * 0.55 + 0.45) * (0.35 + 0.65 * depth ** 3);
    const hollow = Math.max(0, 1 - (reach - 0.5) * 2.2);
    const own = shade(
      blend(blend(DEEP, colour, 0.42 + 0.58 * light), lit, light ** 2 * d.between(0.35, 0.95)),
      d.between(-0.3, 0.26) - hollow * 0.7,
    );
    for (const spread of [-0.75, 0, 0.75]) {
      const length = leaf * d.between(0.7, 1.25);
      const out = unit(add(scale(turned, Math.cos(spread)), scale(flat, Math.sin(spread))));
      const side = unit(sub(flat, scale(out, dot(flat, out))));
      blades.leaf(
        { at: foot, way: scale(out, length), side, wide: length * slim },
        { normal, root: shade(own, -0.55), tip: shade(own, 0.14) },
      );
    }
  }
  return blades.solid();
}
