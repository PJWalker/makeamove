/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  inView,
  NEAR_CLIP_Z,
  paintedBoulder,
  paintedRibbon,
  paintedTube,
  perspectiveDepths,
  viewDist,
} from "./envSculpt";
import { fbm } from "./sculpt";
import type { Palette, Sculptor } from "./sculpt";
import { add, MOTION, normalize, scale, times } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Hollows in the rock, the cave and its kin: a tunnel or chamber running
 * along -z, its walls and roof painted in perspective-spaced, brick-staggered
 * strata strokes with sculpted geological ribs and ledges, plus a grounded
 * floor and hanging stalactites.
 */

export interface Section {
  middle: number;
  halfWidth: number;
  height: number;
}

export interface Hollow {
  near: number;
  far: number;
  section: (z: number) => Section;
  wallPaints: Palette;
  floorPaints: Palette;
  detail?: number;
  ribs?: boolean;
  bare?: (x: number, z: number) => boolean;
}

export function wallPoint({ section }: Hollow, z: number, angle: number): Vec3 {
  const { middle, halfWidth, height } = section(z);
  return [middle + halfWidth * Math.cos(angle), height * Math.sin(angle) ** 0.8, z];
}

export function stratum(paints: Palette, at: Vec3): Vec3 {
  const band = fbm([at[0] * 0.25, at[1] * 1.6 + fbm(scale(at, 0.6)) * 2, at[2] * 0.25]);
  return paints[Math.floor(band * paints.length * 1.6) % paints.length] ?? paints[0];
}

function rockSurface(hollow: Hollow, z: number, angle: number) {
  const { middle, height } = hollow.section(z);
  const base = wallPoint(hollow, z, angle);
  const outward = normalize([base[0] - middle, base[1] - height * 0.3, 0]);
  const macro = (fbm(scale(base, 0.42)) - 0.5) * 3.4;
  const strataStep = Math.sin(base[1] * 2.1 + base[2] * 0.28) * 0.36;
  const crag = (fbm(times(base, [1.6, 2.2, 1.1])) - 0.5) * 0.78;
  const bulge = macro + strataStep + crag;
  const at = add(base, scale(outward, bulge));
  const ledgeTilt = Math.cos(base[1] * 2.1 + base[2] * 0.28) * 0.32;
  const inward = normalize(add(scale(outward, -1), [0, ledgeTilt, 0.14]));
  return { at, inward, bulge, height };
}

/** Perspective-spaced rings of brick-staggered, strata-aligned strokes, plus sculpted rock ribs. */
export function rockWalls(sculpt: Sculptor, hollow: Hollow) {
  const { random, spread, pick, shade, patch } = sculpt;
  const { near, far, wallPaints, detail = 1, ribs = true } = hollow;
  const depths = perspectiveDepths(Math.min(near, NEAR_CLIP_Z), far, 0.056 / detail);

  for (let ring = 0; ring < depths.length; ring++) {
    const z = depths[ring]!;
    const nextZ = depths[ring + 1] ?? far;
    const stepZ = Math.max(0.24, Math.abs(z - nextZ));
    const { halfWidth, height } = hollow.section(z);
    const archLen = Math.PI * 0.5 * (halfWidth + height);
    const dist = viewDist([0, height * 0.5, z]);
    const cols = Math.max(18, Math.min(46, Math.round(archLen / Math.max(0.24, dist * 0.045))));
    const arcStep = archLen / cols;
    const stagger = (ring % 2) * 0.5;

    for (let col = 0; col < cols; col++) {
      const u = (col + stagger + spread(0.18)) / cols;
      if (u < -0.02 || u > 1.02) continue;
      const angle = Math.max(0.02, Math.min(Math.PI - 0.02, u * Math.PI));
      const { at, inward, bulge } = rockSurface(hollow, z + spread(stepZ * 0.24), angle);
      if (at[1] < -0.15 || !inView(at, 4)) continue;

      const roofFade = 1 - 0.72 * (Math.max(0, at[1]) / Math.max(1, height)) ** 2;
      const cavity = 0.82 + Math.max(-0.22, Math.min(0.24, -bulge * 0.12));
      const facing = normalize(add(inward, [spread(0.22), spread(0.18), spread(0.18)]));
      const along: Vec3 = [
        0.18 * Math.sin(at[2] * 0.12 + at[1] * 0.4),
        0.24 * Math.cos(at[0] * 0.16 - at[2] * 0.09),
        1,
      ];
      const baseColour = random() < 0.14 ? pick(wallPaints) : stratum(wallPaints, at);
      patch(
        at,
        facing,
        along,
        [stepZ * (1.15 + random() * 0.35), arcStep * (0.82 + random() * 0.25)],
        scale(shade(baseColour, 0.2), roofFade * cavity),
        0.84 + random() * 0.14,
        random(),
        MOTION.still,
        true,
      );
    }
  }

  if (ribs) {
    for (let z = -2 - random() * 4; z > far + 8; z -= 7 + random() * 5) {
      const points: Vec3[] = [];
      for (let i = 0; i <= 11; i++) {
        const angle = 0.06 + (i / 11) * (Math.PI - 0.12);
        const { at, inward } = rockSurface(hollow, z + Math.sin(angle * 3) * 0.4, angle);
        points.push(add(at, scale(inward, 0.32 + Math.sin(angle * Math.PI) * 0.2)));
      }
      paintedRibbon(sculpt, {
        points,
        radii: [0.42, 0.38],
        colour: pick(wallPaints),
        around: 3,
        segments: 14,
        vary: 0.22,
        opacity: 0.9,
        gradient: [0.95, 0.85],
      });
    }
  }
}

/** The floor between the feet of the walls: perspective-spaced strokes with grounded stones. */
export function rockFloor(sculpt: Sculptor, hollow: Hollow, stones = 16) {
  const { random, spread, pick, shade, patch } = sculpt;
  const { near, far, section, floorPaints, wallPaints, bare, detail = 1 } = hollow;
  const depths = perspectiveDepths(Math.min(near, NEAR_CLIP_Z), far, 0.062 / detail);

  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? far;
    const stepZ = Math.max(0.24, Math.abs(z - nextZ));
    const { middle, halfWidth } = section(z);
    const width = halfWidth * 1.96;
    const dist = viewDist([middle, 0, z]);
    const cols = Math.max(10, Math.min(28, Math.round(width / Math.max(0.24, dist * 0.05))));
    const stepX = width / cols;
    const stagger = (row % 2) * 0.5;

    for (let col = 0; col < cols; col++) {
      const u = (col + stagger + spread(0.2)) / cols;
      const x = middle + (u - 0.5) * width;
      const pz = z + spread(stepZ * 0.24);
      if (bare?.(x, pz) || !inView([x, 0, pz], 3)) continue;

      const edgeRatio = Math.min(1, Math.abs(x - middle) / Math.max(0.5, halfWidth));
      const wear = 1.08 - edgeRatio * edgeRatio * 0.34;
      const ripple = (fbm([x * 0.65, 0, pz * 0.65]) - 0.5) * 0.08;
      patch(
        [x, ripple, pz],
        normalize([spread(0.18), 1, spread(0.18)]),
        [0.45 * Math.sin(pz * 0.14) + spread(0.15), 0.05, 1],
        [stepZ * (1.15 + random() * 0.32), stepX * (0.85 + random() * 0.25)],
        scale(shade(pick(floorPaints), 0.24), wear),
        0.86 + random() * 0.12,
        random(),
        MOTION.still,
        true,
      );
    }
  }

  for (let index = 0; index < stones; index++) {
    const z = 3.2 - random() * 28;
    const { middle, halfWidth } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const radius = 0.22 + random() * 0.48;
    const x = middle + side * (halfWidth - 0.35 - random() * 1.3);
    if (bare?.(x, z)) continue;
    paintedBoulder(sculpt, {
      centre: [x, radius * 0.34, z],
      radii: [radius * 1.3, radius * 0.65, radius],
      colour: pick(wallPaints),
      vary: 0.26,
      detail: 0.85,
      gradient: [1.12, 0.58],
    });
  }
}

/** Stalactites hanging from the roof near the walls with gathering drips, plus rising stalagmites. */
export function spikes(
  sculpt: Sculptor,
  { section, wallPaints }: Hollow,
  { hanging = 18, rising = 9, drip = [0.7, 0.8, 0.9] as Vec3 } = {},
) {
  const { random, pick, speck } = sculpt;
  for (let index = 0; index < hanging; index++) {
    const z = -2.5 - random() * 26;
    const { middle, halfWidth, height } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const angle = side > 0 ? 0.32 + random() * 0.58 : Math.PI - 0.32 - random() * 0.58;
    const root: Vec3 = [
      middle + halfWidth * Math.cos(angle) * 0.9,
      height * Math.sin(angle) ** 0.8 * 0.96,
      z,
    ];
    const long = 0.45 + random() * 1.15;
    const tip = add(root, [(random() - 0.5) * 0.18, -long, 0]);
    paintedTube(sculpt, {
      from: root,
      to: tip,
      radii: [long * 0.14, 0.015],
      colour: pick(wallPaints),
      folds: 5,
      vary: 0.2,
      gradient: [0.72, 1.12],
    });
    speck(tip, [0.014, 0.02, 0.014], drip, 0.92, {
      motion: MOTION.drip,
      phase: random(),
      lit: true,
    });
  }
  for (let index = 0; index < rising; index++) {
    const z = 1 - random() * 22;
    const { middle, halfWidth } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const root: Vec3 = [middle + side * (halfWidth - 0.55 - random() * 0.85), -0.05, z];
    const tall = 0.35 + random() * 0.95;
    paintedTube(sculpt, {
      from: root,
      to: add(root, [(random() - 0.5) * 0.1, tall, 0]),
      radii: [tall * 0.24, 0.025],
      colour: pick(wallPaints),
      folds: 5,
      vary: 0.22,
      gradient: [0.68, 1.15],
    });
  }
}
