/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * A 3D Gaussian splat: a soft, coloured ellipsoid. A cloud of them, packed
 * into one Float32Array by `pack`, is what splatCloud.ts draws.
 */

export type Vec3 = readonly [number, number, number];

/** How a splat moves, worked out on the GPU each frame. */
export const MOTION = {
  still: 0,
  /** Rises from where it sits, cooling and shrinking, then starts again: a tongue of flame. */
  flame: 1,
  /** Circles its light. */
  orbit: 2,
  /** Drifts slowly upwards, fading in and out: dust in the air. */
  drift: 3,
  /** Rises and spreads, thinning out: smoke. */
  smoke: 4,
  /** Swells where it hangs, then falls to the floor: a drip of water. */
  drip: 5,
  /** A subtle full-body idle, separate from environmental motion. */
  idle: 6,
  /** Wanders in a slow loop about where it sits, glowing on and off: a firefly. */
  firefly: 7,
  /** Swells and brightens slowly where it lies, then settles: molten rock. */
  seethe: 8,
  /** Falls from where it sits to the floor, faster and faster, and again: a stream of something pouring. */
  pour: 9,
  /** Drifts down from where it sits, swaying in the wind, and again: falling snow. */
  snow: 10,
  /** Drifts downstream along the river, bobbing on waves, and again: the surface of a flow. */
  flow: 11,
  /** Brightens and dims a little, slowly and out of step with the others: a star. */
  twinkle: 12,
  /** Blasts out from where it sits along its heading (`facing`), spreading and fading: a dragon's breath. */
  breath: 13,
} as const;
export type Motion = (typeof MOTION)[keyof typeof MOTION];

export interface Splat {
  at: Vec3;
  /** Its three principal axes, each as long as one standard deviation. */
  axes: readonly [Vec3, Vec3, Vec3];
  /** Linear RGB. */
  colour: Vec3;
  opacity: number;
  /** Which way its surface faces, for lighting. */
  facing: Vec3;
  /** A glowing splat gives off its own colour, added to what's behind it; the rest are lit by the lights. */
  glow: boolean;
  /** The light it belongs to, whose flicker it shares and whose wandering it follows. */
  light?: number | undefined;
  motion: Motion;
  /** Where in its motion's cycle it starts, from 0 to 1. */
  phase: number;
}

/**
 * Each splat packs into a row of STRIDE numbers: its centre (3), its
 * covariance's xx, xy, xz, yy, yz, zz (6), colour and opacity (4), facing (3),
 * motion, light + 1 (0 for none) and phase (3), and glow (1).
 */
export const STRIDE = 20;

/** A splat's covariance from its axes: xx, xy, xz, yy, yz, zz. */
function covariance([[ax, ay, az], [bx, by, bz], [cx, cy, cz]]: Splat["axes"]) {
  return [
    ax * ax + bx * bx + cx * cx,
    ax * ay + bx * by + cx * cy,
    ax * az + bx * bz + cx * cz,
    ay * ay + by * by + cy * cy,
    ay * az + by * bz + cy * cz,
    az * az + bz * bz + cz * cz,
  ];
}

export function pack(splats: readonly Splat[]): Float32Array {
  const data = new Float32Array(splats.length * STRIDE);
  let row = 0;
  for (const { at, axes, colour, opacity, facing, motion, light, phase, glow } of splats) {
    data.set(at, row);
    data.set(covariance(axes), row + 3);
    data.set(colour, row + 9);
    data[row + 12] = opacity;
    data.set(facing, row + 13);
    data[row + 16] = motion;
    data[row + 17] = (light ?? -1) + 1;
    data[row + 18] = phase;
    data[row + 19] = glow ? 1 : 0;
    row += STRIDE;
  }
  return data;
}

/** The share of still strokes a scene is drawn with: each costs the GPU the same, wherever it lands. */
export const STILL_SHARE = 0.75;
/** The golden ratio's fractional part, which spreads the strokes kept evenly through a scene. */
export const SPREAD = 0.618_034;
/** The screen, in device pixels, at and above which every still stroke left after `thin` is drawn. */
const FULL_SCREEN = 1920 * 1080;
/** The least share of them a smaller screen keeps. */
const LEAST_SHARE = 0.4;

/**
 * The share of a scene's still strokes worth drawing on a screen of this
 * many device pixels: on a smaller one, each covers fewer pixels and fewer
 * are needed. It falls with the square root, so the strokes thin out evenly
 * along each side of the screen.
 */
export function strokeShare(pixels: number) {
  return Math.min(1, Math.max(LEAST_SHARE, Math.sqrt(pixels / FULL_SCREEN)));
}

/** A still stroke's opacity once only `share` of them are drawn, so they cover what all of them did. */
export const thickened = (opacity: number, share: number) => 1 - (1 - opacity) ** (1 / share);

/**
 * Leaves out a share of a scene's still strokes, spread evenly through it,
 * and makes those kept more opaque to make up for the ones gone, so the
 * picture covers as it did. Glows and anything that moves are all kept.
 */
export function thin(splats: readonly Splat[], share = STILL_SHARE): Splat[] {
  return splats.flatMap((splat, index) => {
    if (splat.glow || splat.motion !== MOTION.still) return [splat];
    if ((index * SPREAD) % 1 >= share) return [];
    return [{ ...splat, opacity: thickened(splat.opacity, share) }];
  });
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, by: number): Vec3 => [a[0] * by, a[1] * by, a[2] * by];
export const times = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));

/** Two directions at right angles to `normal` and each other, the first as near to `along` as it can be. */
export function tangents(normal: Vec3, along: Vec3): [Vec3, Vec3] {
  let first = sub(along, scale(normal, dot(along, normal)));
  if (length(first) < 1e-3)
    first = cross(normal, Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  first = normalize(first);
  return [first, cross(normal, first)];
}

/** A linear colour from a CSS hex colour. */
export function hex(code: string): Vec3 {
  const value = Number.parseInt(code.slice(1), 16);
  const channel = (shift: number) => (((value >> shift) & 255) / 255) ** 2.2;
  return [channel(16), channel(8), channel(0)];
}
