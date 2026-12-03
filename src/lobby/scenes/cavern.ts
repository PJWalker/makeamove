/* eslint-disable @typescript-eslint/no-magic-numbers */
import { inView, NEAR_CLIP_Z, paintedTube, perspectiveDepths, viewDist } from "../envSculpt";
import { partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { rockFloor, rockWalls, spikes, wallPoint } from "../rock";
import type { Hollow, Section } from "../rock";
import { scouting } from "../sceneRecipe";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { fbm, palette, sculptor } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, MOTION, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { strays } from "../strays";

/*
 * A deep cavern: the party picking their way along a ledge of black basalt
 * beside a river of molten lava under walls veined with fire, or dark water
 * under crystal-veined arches, with hexagonal basalt columns and pouring falls.
 */

const NEAR = 5;
const FAR = -46;

interface Fluid {
  glow: Vec3;
  light: Vec3;
  surface: Vec3[];
  glowing: number;
  rising: Vec3;
  haze: Vec3;
  ambient: Vec3;
}

const LAVA: Fluid = {
  glow: [1.25, 0.34, 0.05],
  light: scale([1, 0.32, 0.07], 2),
  surface: palette(["#1a1210", "#2a1a14", "#120e0e"]),
  glowing: 0.62,
  rising: [1.4, 0.5, 0.12],
  haze: [0.04, 0.03, 0.03],
  ambient: [0.016, 0.006, 0.004],
};
const WATER: Fluid = {
  glow: [0.3, 0.78, 1.15],
  light: scale([0.3, 0.6, 1], 1.1),
  surface: palette(["#0e1a22", "#122430", "#0a141a", "#16303a"]),
  glowing: 0.3,
  rising: [0.5, 0.7, 0.8],
  haze: [0.05, 0.06, 0.07],
  ambient: [0.006, 0.01, 0.016],
};

/** This cavern's shape, and where its rivers run. */
function cavernOf(random: () => number) {
  const wide = 6.2 + random() * 2;
  const high = 8 + random() * 3;
  const [first, second] = [random() * 6.3, random() * 6.3];
  const section = (z: number): Section => {
    const depth = (NEAR - z) / (NEAR - FAR);
    return {
      middle: Math.sin(z * 0.07 + first) * 1.4,
      halfWidth: (wide - 2 * depth) * (1 + Math.sin(z * 0.23 + second) * 0.08),
      height: (high - 2.5 * depth) * (1 + Math.sin(z * 0.19 + first) * 0.1),
    };
  };
  const sides = random() < 0.35 ? [-1, 1] : [random() < 0.5 ? -1 : 1];
  const ledge = sides.length > 1 ? 1.4 : 2.2 + random();
  const rivers = sides.map((side) => {
    const phase = random() * 6.3;
    return (z: number) => {
      const { middle, halfWidth } = section(z);
      const width = 1.2 + Math.sin(z * 0.13 + phase) * 0.5 + (halfWidth - 5) * 0.3;
      const inner = middle + side * (sides.length > 1 ? ledge : ledge - 2.2);
      return {
        from: Math.min(inner, inner + side * width * 2),
        to: Math.max(inner, inner + side * width * 2),
      };
    };
  });
  const lava = (x: number, z: number) =>
    rivers.some((river) => {
      const { from, to } = river(z);
      return x > from && x < to;
    });
  const path = (z: number) => {
    const { middle } = section(z);
    return sides.length > 1 ? middle : middle - (sides[0] ?? 1) * 1.2;
  };
  return { section, rivers, lava, path };
}
type Cavern = ReturnType<typeof cavernOf>;

/** Perspective-stratified river surface: dark crusts/ripples interleaved with glowing currents. */
function flowing({ random, spread, pick, speck, patch }: Sculptor, shape: Cavern, fluid: Fluid) {
  const depths = perspectiveDepths(NEAR_CLIP_Z, FAR, 0.068);
  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? FAR;
    const stepZ = Math.max(0.28, Math.abs(z - nextZ));
    const dist = viewDist([0, 0, z]);
    const stagger = (row % 2) * 0.5;

    for (const bed of shape.rivers) {
      const { from, to } = bed(z);
      const width = Math.max(0.4, to - from);
      const cols = Math.max(4, Math.min(14, Math.round(width / Math.max(0.26, dist * 0.048))));
      const stepX = width / cols;
      for (let col = 0; col < cols; col++) {
        const u = (col + stagger + spread(0.22)) / cols;
        const x = from + Math.max(0.02, Math.min(0.98, u)) * width;
        const pz = z + spread(stepZ * 0.25);
        if (!inView([x, 0, pz], 3)) continue;

        const heat = fbm([x * 0.6, 0, pz * 0.6]) - 0.62 + fluid.glowing;
        if (heat < 0.36) {
          patch(
            [x, -0.06, pz],
            [spread(0.16), 1, spread(0.16)],
            [spread(0.35), 0, 1],
            [stepZ * (1.1 + random() * 0.35), stepX * (0.85 + random() * 0.25)],
            pick(fluid.surface),
            0.88,
            random(),
            MOTION.flow,
            true,
          );
        } else {
          speck(
            [x, -0.09, pz],
            [stepX * 0.85, 0.025, stepZ * 0.9],
            scale(fluid.glow, 0.14 + (heat - 0.36) * 0.72),
            0.68,
            { motion: random() < 0.72 ? MOTION.flow : MOTION.seethe, phase: random() },
          );
        }
      }
    }
  }

  // Crisp bright current glints carried downstream.
  for (let index = 0; index < 420; index++) {
    const z = FAR + (NEAR_CLIP_Z - FAR) * random() ** 0.85;
    const depth = (NEAR - z) / (NEAR - FAR);
    const bed = pick(shape.rivers);
    const { from, to } = bed(z);
    const size = (0.028 + random() * 0.036) * (0.55 + depth * 2);
    speck(
      [from + random() * (to - from), -0.04, z],
      [size * 0.55, 0.012, size * 2.8],
      scale(fluid.glow, 0.28 + random() * 0.3),
      0.84,
      { motion: MOTION.flow, phase: random() },
    );
  }
}

/** True geological fault-line veins of lava or glittering crystal tracing across the walls. */
function veins({ random, spread, speck }: Sculptor, hollow: Hollow, fluid: Fluid) {
  const count = 12;
  for (let v = 0; v < count; v++) {
    let z = 1 - random() * 34;
    let angle = random() < 0.5 ? 0.12 + random() * 0.75 : Math.PI - 0.12 - random() * 0.75;
    const dirZ = (random() - 0.5) * 0.55;
    const dirA = (random() - 0.5) * 0.08;
    const steps = 16 + Math.floor(random() * 14);
    for (let s = 0; s < steps; s++) {
      z += dirZ + spread(0.18);
      angle = Math.max(0.08, Math.min(Math.PI - 0.08, angle + dirA + spread(0.035)));
      const at = wallPoint(hollow, z, angle);
      if (at[1] < 0.25 || !inView(at, 3)) continue;
      const { middle } = hollow.section(z);
      const inward = at[0] > middle ? -0.55 : 0.55;
      const taper = Math.sin((s / steps) * Math.PI);
      speck(
        add(at, [inward, 0, 0]),
        (0.055 + random() * 0.045) * (0.5 + taper * 0.7),
        scale(fluid.glow, (0.14 + random() * 0.14) * (0.5 + taper * 0.7)),
        0.78,
        { motion: MOTION.seethe, phase: random() },
      );
    }
  }
}

/** Falls pouring from rocky overhangs into the river with churning splash pools. */
function falls({ random, spread, speck }: Sculptor, shape: Cavern, fluid: Fluid) {
  const count = 1 + Math.floor(random() * 3);
  for (let fall = 0; fall < count; fall++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = -9 - random() * 22;
    const { from, to } = river(z);
    const x = (from + to) / 2 + spread(0.4);
    const high = 4.2 + random() * 3.8;
    const wide = 0.22 + random() * 0.38;
    for (let index = 0; index < 110; index++) {
      speck(
        [x + spread(wide), high, z + spread(wide * 0.55)],
        [0.12, 0.34, 0.11],
        scale(fluid.glow, fluid === LAVA ? 0.22 : 0.11),
        0.66,
        { motion: MOTION.pour, phase: random() },
      );
    }
    for (let index = 0; index < 48; index++) {
      const out = random() ** 0.7;
      const angle = random() * Math.PI * 2;
      speck(
        [
          x + Math.cos(angle) * out * 1.7,
          0.03 + random() * 0.14 * (1 - out),
          z + Math.sin(angle) * out * 1.15,
        ],
        0.14 + out * 0.1,
        scale(fluid.glow, (fluid === LAVA ? 0.14 : 0.08) + 0.12 * (1 - out)),
        0.65,
        { motion: MOTION.seethe, phase: random() },
      );
    }
  }
}

/** Embers rising from the lava and smoke rolling up off it, or spray and mist off the water. */
function rising({ random, spread, speck }: Sculptor, shape: Cavern, fluid: Fluid) {
  for (let index = 0; index < 180; index++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = 4 - random() * 34;
    const { from, to } = river(z);
    const at: Vec3 = [from + random() * (to - from) + spread(1.5), random() * 4.2, z];
    speck(at, 0.016 + random() * 0.014, fluid.rising, 0.9, {
      motion: MOTION.drift,
      phase: random(),
      lit: fluid !== LAVA,
    });
  }
  for (let index = 0; index < 75; index++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = 2 - random() * 28;
    const { from, to } = river(z);
    speck([from + random() * (to - from), 0.65, z], 0.34, fluid.haze, 0.15, {
      motion: MOTION.smoke,
      phase: random(),
      lit: true,
    });
  }
}

/** Stepped clusters of hexagonal basalt columns framing the ledges. */
function columns(sculpt: Sculptor, shape: Cavern, paints: Hollow["wallPaints"]) {
  const { random, spread, pick } = sculpt;
  for (let cluster = 0; cluster < 6; cluster++) {
    const z = 1.5 - cluster * 4.6 - random() * 2;
    const { middle, halfWidth } = shape.section(z);
    const side = cluster % 2 === 0 ? -1 : 1;
    const x = middle + side * (halfWidth - 1.1 - random() * 0.9);
    if (shape.lava(x, z)) continue;
    const count = 3 + Math.floor(random() * 4);
    for (let index = 0; index < count; index++) {
      const at: Vec3 = [x + spread(0.65), -0.05, z + spread(0.65)];
      const tall = 0.7 + random() * 2.4;
      paintedTube(sculpt, {
        from: at,
        to: add(at, [0, tall, 0]),
        radii: [0.22, 0.2],
        colour: pick(paints),
        folds: 6,
        vary: 0.2,
        gradient: [0.68, 1.18],
      });
    }
  }
}

function deepCavern(random: () => number, splats: Splat[]) {
  const shape = cavernOf(random);
  const fluid = random() < 0.6 ? LAVA : WATER;
  const hollow: Hollow = {
    near: NEAR,
    far: FAR,
    section: shape.section,
    wallPaints: palette(["#2a2422", "#1e1a1a", "#3a2e28", "#4a3428", "#16121a", "#2e2020"]),
    floorPaints: palette(["#2a2220", "#1e1816", "#3a2c24", "#241c1c"]),
    bare: shape.lava,
    ribs: true,
  };
  const rock = sculptor(random, splats, 260);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, hollow);
  rockFloor(rock, hollow, 14);
  spikes(rock, hollow, { hanging: 14, rising: 7, drip: scale(fluid.glow, 0.45) });
  flowing(rock, shape, fluid);
  veins(rock, hollow, fluid);
  falls(rock, shape, fluid);
  rising(rock, shape, fluid);
  columns(rock, shape, hollow.wallPaints);
  const glows: Light[] = [0, 1, 2].map((index) => {
    const z = 2 - index * 9 - random() * 5;
    const river = shape.rivers[index % shape.rivers.length] ?? shape.rivers[0];
    const { from, to } = river?.(z) ?? { from: 0, to: 0 };
    return {
      at: [(from + to) / 2, 0.8, z],
      colour: fluid.light,
      reach: 10,
      period: 6 + random() * 3,
      scouts: [],
    };
  });
  const scouts = scouting(() => {
    const z = -10 - random() * 20;
    return [shape.path(z) + (random() - 0.5) * 5, 1.4 + random() * 3, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    return [shape.path(at) + (random() - 0.5) * 1.2, 0, at];
  };
  strays(people, () => spot(-10 - random() * 5));
  const places = [spot(1.2), spot(-1.8), spot(-4.8), spot(-7.4)] as const;
  const lights = party(people, places, { scouts });
  return {
    lights: [...lights, ...glows],
    partyAt: partyTorsoCentres(places),
    ambient: fluid.ambient,
  };
}

export default deepCavern satisfies SceneRecipe;
