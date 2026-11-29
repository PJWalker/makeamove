/* eslint-disable @typescript-eslint/no-magic-numbers */
import { party } from "../party";
import { rockFloor, rockWalls, spikes, wallPoint } from "../rock";
import type { Hollow, Section } from "../rock";
import { fbm, palette, sculptor } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { scouting } from "../sceneRecipe";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { add, MOTION, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";

/*
 * A fiery cavern: the party picking their way along a ledge of black rock
 * beside a river of lava, under walls veined with fire, through rising
 * embers and smoke. Each cavern has its own river, on one side or both, its
 * own falls of lava pouring from the walls, and its own rock.
 */

const NEAR = 8;
const FAR = -46;

const LAVA: Vec3 = [1.6, 0.42, 0.06];
const LAVALIGHT = scale([1, 0.32, 0.07], 2);
const EMBER: Vec3 = [1.4, 0.5, 0.12];

/** This cavern's shape, and where its rivers of lava run. */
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
  // A river on one side, or both, leaving a ledge to walk along.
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

/** The river of lava: a glowing surface that seethes, with crusts of cooling rock drifting on it. */
function lavaRiver({ random, spread, pick, speck, patch }: Sculptor, shape: Cavern) {
  const crust = palette(["#1a1210", "#2a1a14", "#120e0e"]);
  for (let index = 0; index < 9000; index++) {
    const z = FAR + (NEAR - FAR) * random();
    const depth = (NEAR - z) / (NEAR - FAR);
    if (random() > 1 - depth * 0.7) continue;
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const { from, to } = river(z);
    const x = from + random() * (to - from);
    const heat = fbm([x * 0.6, 0, z * 0.6]);
    const size = (0.08 + random() * 0.1) * (0.4 + depth * 2.4);
    if (heat < 0.38) {
      patch(
        [x, -0.06, z],
        [spread(0.2), 1, spread(0.2)],
        [spread(1), 0, 1],
        [size * 2.4, size * 1.2],
        pick(crust),
        0.85,
        random(),
      );
    } else {
      speck(
        [x, -0.1, z],
        [size * 1.6, 0.02, size * 1.6],
        scale(LAVA, 0.1 + (heat - 0.38) * 0.6),
        0.6,
        {
          motion: MOTION.seethe,
          phase: random(),
        },
      );
    }
  }
}

/** Cracks in the walls where the fire shows through. */
function veins({ random, speck }: Sculptor, hollow: Hollow) {
  for (let index = 0; index < 5000; index++) {
    const z = 4 - random() * 40;
    const at = wallPoint(hollow, z, random() * Math.PI);
    const crack = Math.abs(fbm(scale(at, 0.7)) - 0.5);
    if (crack > 0.025 || at[1] < 0.2) continue;
    const { middle } = hollow.section(z);
    const inward = at[0] > middle ? -0.6 : 0.6;
    speck(
      add(at, [inward, 0, 0]),
      0.05 + random() * 0.04,
      scale(LAVA, 0.1 + random() * 0.12),
      0.7,
      {
        motion: MOTION.seethe,
        phase: random(),
      },
    );
  }
}

/** Falls of lava pouring from high in the walls into the river. */
function lavaFalls({ random, spread, speck }: Sculptor, shape: Cavern) {
  const count = 1 + Math.floor(random() * 3);
  for (let fall = 0; fall < count; fall++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = -10 - random() * 22;
    const { from, to } = river(z);
    const x = (from + to) / 2 + spread(0.4);
    const high = 4 + random() * 4;
    const wide = 0.2 + random() * 0.4;
    for (let index = 0; index < 360; index++) {
      speck(
        [x + spread(wide), high, z + spread(wide * 0.6)],
        [0.09, 0.22, 0.09],
        scale(LAVA, 0.5),
        0.55,
        {
          motion: MOTION.pour,
          phase: random(),
        },
      );
    }
    for (let index = 0; index < 50; index++) {
      speck(
        [x + spread(0.8), 0.05 + random() * 0.2, z + spread(0.6)],
        0.12,
        scale(LAVA, 0.4),
        0.6,
        {
          motion: MOTION.seethe,
          phase: random(),
        },
      );
    }
  }
}

/** Embers rising from the lava, and smoke rolling up off it. */
function embersAndSmoke({ random, spread, speck }: Sculptor, shape: Cavern) {
  for (let index = 0; index < 420; index++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = 6 - random() * 36;
    const { from, to } = river(z);
    const at: Vec3 = [from + random() * (to - from) + spread(1.5), random() * 4, z];
    speck(at, 0.012 + random() * 0.012, EMBER, 0.9, { motion: MOTION.drift, phase: random() });
  }
  for (let index = 0; index < 160; index++) {
    const river = shape.rivers[Math.floor(random() * shape.rivers.length)];
    if (!river) continue;
    const z = 2 - random() * 30;
    const { from, to } = river(z);
    speck([from + random() * (to - from), 0.6, z], 0.25, [0.04, 0.03, 0.03], 0.12, {
      motion: MOTION.smoke,
      phase: random(),
      lit: true,
    });
  }
}

/** Columns of basalt, standing in clusters by the walls. */
function columns(
  { random, spread, pick, tube }: Sculptor,
  shape: Cavern,
  paints: Hollow["wallPaints"],
) {
  for (let cluster = 0; cluster < 6; cluster++) {
    const z = 2 - random() * 28;
    const { middle, halfWidth } = shape.section(z);
    const side = random() < 0.5 ? -1 : 1;
    const x = middle + side * (halfWidth - 1 - random());
    if (shape.lava(x, z)) continue;
    for (let index = 0; index < 3 + Math.floor(random() * 5); index++) {
      const at: Vec3 = [x + spread(0.6), -0.05, z + spread(0.6)];
      tube(at, add(at, [0, 0.6 + random() * 2.2, 0]), [0.2, 0.18], pick(paints), {
        folds: 6,
        vary: 0.2,
      });
    }
  }
}

function fieryCavern(random: () => number, splats: Splat[]) {
  const shape = cavernOf(random);
  const hollow: Hollow = {
    near: NEAR,
    far: FAR,
    section: shape.section,
    wallPaints: palette(["#2a2422", "#1e1a1a", "#3a2e28", "#4a3428", "#16121a", "#2e2020"]),
    floorPaints: palette(["#2a2220", "#1e1816", "#3a2c24", "#241c1c"]),
    strokes: { walls: 62_000, floor: 20_000 },
    bare: shape.lava,
  };
  const rock = sculptor(random, splats, 260);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, hollow);
  rockFloor(rock, hollow, 18);
  spikes(rock, hollow, { hanging: 16, rising: 8, drip: scale(LAVA, 0.4) });
  lavaRiver(rock, shape);
  veins(rock, hollow);
  lavaFalls(rock, shape);
  embersAndSmoke(rock, shape);
  columns(rock, shape, hollow.wallPaints);
  const glows: Light[] = [0, 1, 2].map((index) => {
    const z = 2 - index * 9 - random() * 5;
    const river = shape.rivers[index % shape.rivers.length] ?? shape.rivers[0];
    const { from, to } = river?.(z) ?? { from: 0, to: 0 };
    return {
      at: [(from + to) / 2, 0.8, z],
      colour: LAVALIGHT,
      reach: 10,
      period: 6 + random() * 3,
      scouts: [],
    };
  });
  // Over the lava, further in.
  const scouts = scouting(() => {
    const z = -10 - random() * 20;
    return [shape.path(z) + (random() - 0.5) * 5, 1.4 + random() * 3, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    return [shape.path(at) + (random() * 2 - 1) * 0.6, 0, at];
  };
  const lights = party(people, [spot(1.2), spot(-1.8), spot(-4.8), spot(-7.4)], { scouts });
  return { lights: [...lights, ...glows], ambient: [0.016, 0.006, 0.004] as Vec3 };
}

export default fieryCavern satisfies SceneRecipe;
