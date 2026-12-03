/* eslint-disable @typescript-eslint/no-magic-numbers */
import { add, hex, length, MOTION, normalize, scale, sub, tangents, times } from "./splat";
import type { Motion, Splat, Vec3 } from "./splat";

/*
 * The tools the backdrop's scenes (scenes/) are sculpted with: smooth noise
 * for natural shapes, and a sculptor that lays splats over ellipsoids and
 * tubes like brush strokes.
 *
 * Distances are in metres. y is up and the floor is at y = 0; the viewer
 * looks along -z (see VIEWER in backdropScene.ts).
 */

export type Palette = [Vec3, ...Vec3[]];
export const palette = ([first, ...rest]: [string, ...string[]]): Palette => [
  hex(first),
  ...rest.map((code) => hex(code)),
];

export const ease = (t: number) => t * t * (3 - 2 * t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A repeatable number in [0, 1) for a lattice point. */
function hash(x: number, y: number, z: number) {
  let h = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263) + Math.imul(z, 1_440_662_683);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

/** Smooth noise in [0, 1), the same for the same point. */
export function noise([x, y, z]: Vec3): number {
  const [cellX, cellY, cellZ] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [ease(x - cellX), ease(y - cellY), ease(z - cellZ)];
  const plane = (dz: number) =>
    lerp(
      lerp(hash(cellX, cellY, cellZ + dz), hash(cellX + 1, cellY, cellZ + dz), u),
      lerp(hash(cellX, cellY + 1, cellZ + dz), hash(cellX + 1, cellY + 1, cellZ + dz), u),
      v,
    );
  return lerp(plane(0), plane(1), w);
}

/** Noise with finer detail layered over it, roughly in [0, 1). */
export function fbm(point: Vec3, octaves = 3): number {
  let sum = 0;
  let weight = 0.5;
  let at = point;
  for (let octave = 0; octave < octaves; octave++) {
    sum += noise(at) * weight;
    weight /= 2;
    at = scale(at, 2.03);
  }
  return sum / (1 - weight * 2);
}

/** How finely a shape is covered, and how it's coloured. */
interface Finish {
  /** How much each splat's brightness varies, either way. */
  vary?: number;
  /** For a tube: how many folds run along it, as in cloth. */
  folds?: number;
  /** A repeating motion for the shape, used for subtle character idle. */
  motion?: Motion;
  /** Where in the motion cycle the shape begins. */
  phase?: number;
}

/**
 * Lays splats over shapes into `splats`, from one stream of random numbers,
 * `density` splats to the square metre.
 */
export function sculptor(random: () => number, splats: Splat[], density: number) {
  const spread = (range: number) => (random() * 2 - 1) * range;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
  const shade = (colour: Vec3, vary: number) => scale(colour, 1 + spread(vary));
  const direction = (): Vec3 => {
    for (;;) {
      const v: Vec3 = [spread(1), spread(1), spread(1)];
      const size = length(v);
      if (size > 0.05 && size <= 1) return scale(v, 1 / size);
    }
  };

  /** A flat splat lying on a surface, longest `along`. */
  const patch = (
    at: Vec3,
    facing: Vec3,
    along: Vec3,
    [long, wide]: [number, number],
    colour: Vec3,
    opacity: number,
    phase = 0,
    motion: Motion = MOTION.still,
    aligned = false,
  ) => {
    const [first, second] = tangents(facing, along);
    splats.push({
      at,
      axes: [scale(first, long), scale(second, wide), scale(facing, Math.min(long, wide) * 0.2)],
      colour,
      opacity,
      facing,
      glow: false,
      aligned,
      motion,
      phase,
    });
  };

  /** Covers an ellipsoid's surface. */
  const ellipsoid = (
    centre: Vec3,
    radii: Vec3,
    colour: Vec3,
    { vary = 0.18, motion = MOTION.still, phase = 0 }: Finish = {},
  ) => {
    const [a, b, c] = radii;
    const p = 1.6;
    const area = 4 * Math.PI * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p);
    const count = Math.max(6, Math.round(area * density));
    const size = Math.sqrt(area / count) * 0.8;
    for (let index = 0; index < count; index++) {
      const unit = direction();
      const facing = normalize([unit[0] / a, unit[1] / b, unit[2] / c]);
      const [brush] = tangents(facing, [spread(0.8), spread(0.8), spread(0.8)]);
      patch(
        add(centre, times(radii, unit)),
        facing,
        add(brush, scale(direction(), 0.08)),
        [size * (3.2 + random() * 2.2), size * (0.22 + random() * 0.18)],
        shade(colour, vary),
        0.74 + random() * 0.18,
        phase + spread(0.08),
        motion,
      );
    }
  };

  /** Covers a tube that narrows from one end to the other; a radius of 0 makes a cone. */
  const tube = (
    from: Vec3,
    to: Vec3,
    [start, end]: [number, number],
    colour: Vec3,
    { vary = 0.18, folds = 0, motion = MOTION.still, phase = 0 }: Finish = {},
  ) => {
    const axis = sub(to, from);
    const along = normalize(axis);
    const [first, second] = tangents(along, [0, 0, 1]);
    const area = Math.PI * (start + end) * length(axis) + Math.PI * start * start;
    const count = Math.max(6, Math.round(area * density));
    const size = Math.sqrt(area / count) * 0.8;
    for (let index = 0; index < count; index++) {
      const t = random();
      const angle = random() * Math.PI * 2;
      const radial = add(scale(first, Math.cos(angle)), scale(second, Math.sin(angle)));
      // Folds swell out and catch the light, and sink back into shade.
      const fold = folds ? Math.sin(angle * folds + t * 1.5) : 0;
      const radius = (start + (end - start) * t) * (1 + 0.05 * fold);
      patch(
        add(add(from, scale(axis, t)), scale(radial, radius)),
        radial,
        along,
        [size * 1.5, size * 0.8],
        scale(shade(colour, vary), 1 + 0.22 * fold),
        0.92,
        phase,
        motion,
      );
    }
  };

  /** A small splat on its own: it gives off light of its own unless it's `lit`. */
  const speck = (
    at: Vec3,
    size: Vec3 | number,
    colour: Vec3,
    opacity: number,
    {
      light,
      motion = MOTION.still,
      phase = 0,
      lit = false,
      heading = [0, 0, 1],
    }: { light?: number; motion?: Motion; phase?: number; lit?: boolean; heading?: Vec3 } = {},
  ) => {
    const [x, y, z] = typeof size === "number" ? [size, size, size] : size;
    splats.push({
      at,
      axes: [
        [x, 0, 0],
        [0, y, 0],
        [0, 0, z],
      ],
      colour,
      opacity,
      facing: heading,
      glow: !lit,
      light,
      motion,
      phase,
    });
  };

  return { random, spread, pick, shade, patch, ellipsoid, tube, speck };
}

export type Sculptor = ReturnType<typeof sculptor>;

/** Colours shared by the party and the things they find. */
export const STEEL = hex("#6a6e78");
export const DARK_STEEL = hex("#3a3d44");
export const CHAIN = hex("#4a4e56");
export const WOOD = hex("#5a3c22");
export const LEATHER = hex("#6a4a2c");
export const DARK_LEATHER = hex("#3e2a1a");
export const BOOT = hex("#2a1e16");
export const BRONZE = hex("#a07a3a");
export const GOLD = hex("#b08a3a");
export const SKIN = hex("#c8a080");
export const BONE = hex("#d8c8a0");
/** Snow, as it lies on the ground. */
export const SNOW = palette(["#c8d0dc", "#b0bac8", "#d8dee6", "#9ca8b8"]);
