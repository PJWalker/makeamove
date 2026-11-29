/* eslint-disable @typescript-eslint/no-magic-numbers */
import { fbm } from "./sculpt";
import type { Palette, Sculptor } from "./sculpt";
import { add, MOTION, normalize, scale, times } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Hollows in the rock, the cave and its kin: a tunnel or chamber running
 * along -z, its walls and roof painted in strokes that follow the strata,
 * and a floor between their feet. The rock is seen from further off than the
 * party, so it's laid on coarser, and more coarsely still with distance.
 */

export interface Section {
  /** Where the hollow's middle is, across. */
  middle: number;
  halfWidth: number;
  height: number;
}

export interface Hollow {
  /** Its near and far ends. */
  near: number;
  far: number;
  /** Its shape at a depth. */
  section: (z: number) => Section;
  wallPaints: Palette;
  floorPaints: Palette;
  /** How many strokes to try for the walls and the floor; some are left out, further off. */
  strokes: { walls: number; floor: number };
  /** Leaves the floor bare where something else covers it. */
  bare?: (x: number, z: number) => boolean;
}

/** How far into the hollow a depth is, from 0 at the near end to 1 at the far end. */
export const depthIn = ({ near, far }: Hollow, z: number) => (near - z) / (near - far);

/** A point on the hollow's walls or roof, `angle` round from the right (0) over the top to the left (π), before the rock bulges. */
export function wallPoint({ section }: Hollow, z: number, angle: number): Vec3 {
  const { middle, halfWidth, height } = section(z);
  return [middle + halfWidth * Math.cos(angle), height * Math.sin(angle) ** 0.8, z];
}

/** Picks a paint in bands, as strata run through rock. */
export function stratum(paints: Palette, at: Vec3): Vec3 {
  const band = fbm([at[0] * 0.25, at[1] * 1.6 + fbm(scale(at, 0.6)) * 2, at[2] * 0.25]);
  return paints[Math.floor(band * paints.length * 1.6) % paints.length] ?? paints[0];
}

/** The hollow's walls and roof, each splat a stroke following the rock's strata. */
export function rockWalls({ random, spread, pick, shade, patch }: Sculptor, hollow: Hollow) {
  const { near, far, section, wallPaints, strokes } = hollow;
  for (let index = 0; index < strokes.walls; index++) {
    const z = far + (near - far) * random();
    const depth = depthIn(hollow, z);
    if (random() > 1 - depth * 0.78) continue;
    const { middle, height } = section(z);
    const base = wallPoint(hollow, z, random() * Math.PI);
    const outward = normalize([base[0] - middle, base[1] - height * 0.3, 0]);
    const bulge =
      (fbm(scale(base, 0.45)) - 0.5) * 3.8 +
      (fbm(times(base, [1.8, 2.4, 1.2])) - 0.5) * 0.9 +
      Math.sin(base[2] * 0.31 + base[1] * 1.7) * 0.42;
    const at = add(base, scale(outward, bulge));
    if (at[1] < -0.1) continue;
    const facing = normalize(add(scale(outward, -1), [spread(0.35), spread(0.35), spread(0.35)]));
    const roof = 1 - 0.8 * (Math.max(0, at[1]) / height) ** 2;
    const size = (0.045 + random() * 0.07) * (0.32 + depth * 2.75);
    patch(
      at,
      facing,
      [
        0.12 * Math.sin(at[2] * 0.09 + at[0] * 0.16),
        0.3 * Math.sin(at[0] * 0.12 - at[2] * 0.08),
        1,
      ],
      [size * (2.2 + random() * 1.8), size * (0.38 + random() * 0.22)],
      scale(shade(random() < 0.15 ? pick(wallPaints) : stratum(wallPaints, at), 0.25), roof),
      0.55 + random() * 0.4,
      random(),
    );
  }
}

/** The floor between the feet of the walls, with loose stones on it. */
export function rockFloor(
  { random, spread, pick, shade, patch, ellipsoid }: Sculptor,
  hollow: Hollow,
  stones = 26,
) {
  const { near, far, section, floorPaints, wallPaints, strokes, bare } = hollow;
  for (let index = 0; index < strokes.floor; index++) {
    const z = far + (near - far) * random();
    const depth = depthIn(hollow, z);
    if (random() > 1 - depth * 0.88) continue;
    const { middle, halfWidth } = section(z);
    const x = middle + spread(halfWidth * 0.97);
    if (bare?.(x, z)) continue;
    const size = (0.05 + random() * 0.08) * (0.32 + depth * 2.75);
    patch(
      [x, spread(0.018), z],
      normalize([spread(0.2), 1, spread(0.2)]),
      [0.55 + 0.25 * Math.sin(z * 0.11), 0.08 * Math.sin(x * 0.22), 1],
      [size * (2.4 + random() * 1.8), size * (0.38 + random() * 0.24)],
      shade(pick(floorPaints), 0.3),
      0.6 + random() * 0.35,
      random(),
    );
  }
  for (let index = 0; index < stones; index++) {
    const z = 4 - random() * 30;
    const { middle, halfWidth } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const radius = 0.2 + random() * 0.5;
    const x = middle + side * (halfWidth - 0.4 - random() * 1.4);
    if (bare?.(x, z)) continue;
    ellipsoid([x, radius * 0.4, z], [radius * 1.3, radius * 0.7, radius], pick(wallPaints), {
      vary: 0.3,
    });
  }
}

/**
 * Stalactites hanging from the roof near the walls, each with a `drip`
 * gathering at its tip, and stalagmites rising beside them.
 */
export function spikes(
  { random, pick, tube, speck }: Sculptor,
  { section, wallPaints }: Hollow,
  { hanging = 22, rising = 10, drip = [0.7, 0.8, 0.9] as Vec3 } = {},
) {
  for (let index = 0; index < hanging; index++) {
    const z = -4 - random() * 24;
    const { middle, halfWidth, height } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const angle = side > 0 ? 0.35 + random() * 0.55 : Math.PI - 0.35 - random() * 0.55;
    const root: Vec3 = [
      middle + halfWidth * Math.cos(angle) * 0.92,
      height * Math.sin(angle) ** 0.8 * 0.97,
      z,
    ];
    const long = 0.4 + random() * 1;
    const tip = add(root, [(random() - 0.5) * 0.2, -long, 0]);
    tube(root, tip, [long * 0.14, 0.01], pick(wallPaints));
    speck(tip, [0.012, 0.016, 0.012], drip, 0.9, {
      motion: MOTION.drip,
      phase: random(),
      lit: true,
    });
  }
  for (let index = 0; index < rising; index++) {
    const z = 1 - random() * 22;
    const { middle, halfWidth } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const root: Vec3 = [middle + side * (halfWidth - 0.6 - random() * 0.9), -0.05, z];
    const tall = 0.3 + random() * 0.9;
    tube(root, add(root, [(random() - 0.5) * 0.1, tall, 0]), [tall * 0.25, 0.02], pick(wallPaints));
  }
}
