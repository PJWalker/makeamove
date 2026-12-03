/* eslint-disable @typescript-eslint/no-magic-numbers */
import { godRay, partyTorsoCentres } from "../godRays";
import { party } from "../party";
import {
  BONE,
  BRONZE,
  DARK_LEATHER,
  DARK_STEEL,
  GOLD,
  palette,
  sculptor,
  STEEL,
  WOOD,
} from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { rockFloor, rockWalls, spikes } from "../rock";
import type { Hollow, Section } from "../rock";
import { scouting } from "../sceneRecipe";
import { strays } from "../strays";
import type { SceneRecipe } from "../sceneRecipe";

/*
 * The party making their way down a cave by torchlight and the wizard's
 * wisp. They keep to the sides and the bottom; the cave runs off into
 * darkness at the top and centre, behind the interface.
 */

/** The cave's near and far ends. */
const NEAR = 8;
const FAR = -46;

/** The tunnel at a depth: where its middle is, and its half width and height. */
function section(z: number): Section {
  const depth = (NEAR - z) / (NEAR - FAR);
  const twist = 1 - Math.max(0, 1 - depth * 1.45);
  const weave = Math.sin(z * 0.16) * 1.15 + Math.sin(z * 0.055 + 0.9) * 0.7;
  const bulge = Math.sin(z * 0.27 + 0.6) * 0.48 + Math.sin(z * 0.71 - 1.1) * 0.18;
  const arch = Math.sin(z * 0.21 - 0.4) * 0.38 + Math.sin(z * 0.63 + 0.8) * 0.16;
  return {
    middle: -0.0022 * Math.min(0, z) ** 2 + weave * twist,
    halfWidth: (4.9 - 1.9 * depth) * (1 + bulge * 0.18),
    height: (5.3 - 1.7 * depth) * (1 + arch * 0.12),
  };
}

const CAVE: Hollow = {
  near: NEAR,
  far: FAR,
  section,
  wallPaints: palette(["#7a5a38", "#60442e", "#4a3832", "#3e343e", "#96704a", "#2c2224"]),
  floorPaints: palette(["#705438", "#543e2c", "#3a2e2a", "#8a6842"]),
  strokes: { walls: 60_000, floor: 22_000 },
};
/** One of the larger points of interest that can appear in a cave. */
function caveDiscovery(sculpt: Sculptor) {
  const { random, spread, pick, ellipsoid, tube, speck } = sculpt;
  const z = 1 - random() * 29;
  const { middle, halfWidth } = section(z);
  const side = random() < 0.5 ? -1 : 1;
  const discoveries = ["torch", "door", "trap", "particles", "skeleton", "sword", "blood"] as const;

  switch (pick(discoveries)) {
    case "torch": {
      const at: Vec3 = [middle + side * (halfWidth - 0.12), 1.2 + random() * 1.8, z];
      tube(add(at, [side * 0.12, -0.48, 0]), at, [0.035, 0.025], BRONZE, { vary: 0.18 });
      ellipsoid(add(at, [0, 0.03, 0]), [0.04, 0.045, 0.04], DARK_STEEL);
      const flameColour = pick([hex("#66d6ff"), hex("#b56cff"), hex("#62f4a5"), hex("#ff89c9")]);
      for (let index = 0; index < 38; index++) {
        speck(
          add(at, [spread(0.055), 0.12 + random() * 0.32, spread(0.055)]),
          [0.026, 0.045, 0.026],
          flameColour,
          0.72,
          { motion: MOTION.drift, phase: random(), lit: true },
        );
      }
      break;
    }
    case "door": {
      const width = 0.65 + random() * 0.35;
      const height = 1.7 + random() * 0.55;
      const base: Vec3 = [middle + side * (halfWidth - 0.08), 0.02, z];
      tube(add(base, [0, 0, -width]), add(base, [0, height, -width]), [0.075, 0.075], WOOD);
      tube(add(base, [0, 0, width]), add(base, [0, height, width]), [0.075, 0.075], WOOD);
      tube(add(base, [0, height, -width]), add(base, [0, height, width]), [0.075, 0.075], WOOD);
      for (let panel = 0; panel < 3; panel++) {
        const y = 0.35 + panel * 0.48;
        ellipsoid(add(base, [side * 0.015, y, spread(0.15)]), [0.028, 0.12, 0.28], WOOD, {
          vary: 0.22,
        });
      }
      ellipsoid(add(base, [side * 0.09, height * 0.48, 0]), [0.055, 0.055, 0.055], BRONZE);
      break;
    }
    case "trap": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.65), 0.018, z];
      const radius = 0.32 + random() * 0.34;
      ellipsoid(centre, [radius, 0.018, radius * 0.65], DARK_STEEL, { vary: 0.12 });
      for (let spike = 0; spike < 7; spike++) {
        const angle = random() * Math.PI * 2;
        const distance = Math.sqrt(random()) * radius;
        const at = add(centre, [
          Math.cos(angle) * distance,
          0.02,
          Math.sin(angle) * distance * 0.65,
        ]);
        tube(
          at,
          add(at, [spread(0.03), 0.16 + random() * 0.16, spread(0.03)]),
          [0.018, 0.002],
          STEEL,
          { vary: 0.25 },
        );
      }
      break;
    }
    case "particles": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.65), 0.5 + random() * 1.8, z];
      const colour = pick([hex("#75baff"), hex("#dc82ff"), hex("#72f0c1"), hex("#ffd66b")]);
      for (let index = 0; index < 30; index++) {
        speck(
          add(centre, [spread(0.55), spread(0.6), spread(0.55)]),
          0.018 + random() * 0.018,
          colour,
          0.75,
          { motion: MOTION.drift, phase: random(), lit: true },
        );
      }
      break;
    }
    case "skeleton": {
      const base: Vec3 = [middle + spread(halfWidth * 0.65), 0.12, z];
      ellipsoid(add(base, [0, 0.72, 0]), [0.12, 0.14, 0.11], BONE, { vary: 0.12 });
      tube(add(base, [0, 0.58, 0]), add(base, [0, 0.22, 0]), [0.035, 0.025], BONE, { vary: 0.12 });
      tube(
        add(base, [-0.08, 0.5, 0]),
        add(base, [-0.38, 0.22, spread(0.12)]),
        [0.028, 0.018],
        BONE,
      );
      tube(add(base, [0.08, 0.5, 0]), add(base, [0.38, 0.22, spread(0.12)]), [0.028, 0.018], BONE);
      tube(add(base, [-0.08, 0.22, 0]), add(base, [-0.32, 0.03, 0.18]), [0.035, 0.018], BONE);
      tube(add(base, [0.08, 0.22, 0]), add(base, [0.32, 0.03, -0.18]), [0.035, 0.018], BONE);
      break;
    }
    case "sword": {
      const base: Vec3 = [middle + spread(halfWidth * 0.65), 0.06, z];
      const bladeTip = add(base, [0.65 + random() * 0.22, 0.09, spread(0.18)]);
      tube(base, bladeTip, [0.018, 0.008], STEEL, { vary: 0.08 });
      tube(add(base, [-0.11, 0, -0.04]), add(base, [0.11, 0, 0.04]), [0.025, 0.025], GOLD);
      tube(
        add(base, [-0.16, -0.04, -0.02]),
        add(base, [-0.22, 0.02, 0.02]),
        [0.028, 0.02],
        DARK_LEATHER,
      );
      break;
    }
    case "blood": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.65), 0.018, z];
      const radius = 0.22 + random() * 0.5;
      const blood = pick([hex("#7a1717"), hex("#981f1f"), hex("#5e1218")]);
      for (let index = 0; index < 42; index++) {
        const angle = random() * Math.PI * 2;
        const distance = Math.sqrt(random()) * radius;
        speck(
          add(centre, [Math.cos(angle) * distance, 0, Math.sin(angle) * distance * 0.55]),
          [0.024, 0.006, 0.024],
          blood,
          0.82,
          { lit: true },
        );
      }
      break;
    }
    default: {
      break;
    }
  }
}

/** Small environmental features that vary in placement and appearance with every cave. */
function caveDetails(sculpt: Sculptor) {
  const { random, spread, pick, ellipsoid, tube, speck } = sculpt;
  const crystalColours = [hex("#6688aa"), hex("#8870a0"), hex("#75a8a0"), hex("#a49a78")];

  for (let cluster = 0; cluster < 14; cluster++) {
    const z = 2 - random() * 30;
    const { middle, halfWidth } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const base: Vec3 = [middle + side * (halfWidth - 1.2 - random() * 0.8), 0.02, z];
    const crystal = pick(crystalColours);
    const count = 3 + Math.floor(random() * 5);
    for (let index = 0; index < count; index++) {
      const tall = 0.12 + random() * 0.48;
      const offset: Vec3 = [spread(0.18), 0, spread(0.18)];
      const tip = add(base, add(offset, [(random() - 0.5) * 0.08, tall, (random() - 0.5) * 0.08]));
      tube(add(base, offset), tip, [0.018 + random() * 0.018, 0.002], crystal, { vary: 0.18 });
      speck(tip, 0.015, crystal, 0.8, { lit: true });
    }
  }

  for (let patch = 0; patch < 12; patch++) {
    const z = 2 - random() * 27;
    const { middle, halfWidth } = section(z);
    const centre: Vec3 = [middle + spread(halfWidth * 0.7), 0.015, z];
    const count = 2 + Math.floor(random() * 4);
    const cap = pick([hex("#7a4e32"), hex("#9a7650"), hex("#5f663e"), hex("#8a6a78")]);
    for (let index = 0; index < count; index++) {
      const at = add(centre, [spread(0.32), 0, spread(0.32)]);
      const height = 0.05 + random() * 0.12;
      tube(at, add(at, [0, height, 0]), [0.018, 0.024], BONE, { vary: 0.2 });
      ellipsoid(
        add(at, [0, height + 0.025, 0]),
        [0.055 + random() * 0.025, 0.022, 0.055 + random() * 0.025],
        cap,
        { vary: 0.25 },
      );
    }
  }

  for (let pool = 0; pool < 5; pool++) {
    const z = -3 - random() * 24;
    const { middle, halfWidth } = section(z);
    const centre: Vec3 = [middle + spread(halfWidth * 0.45), 0.022, z];
    const radius = 0.25 + random() * 0.65;
    for (let index = 0; index < 30; index++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius;
      speck(
        add(centre, [Math.cos(angle) * distance, 0, Math.sin(angle) * distance * 0.55]),
        [0.018, 0.008, 0.018],
        pick([hex("#31465a"), hex("#456078"), hex("#6f7d7e")]),
        0.45,
        { lit: true },
      );
    }
  }

  for (let root = 0; root < 9; root++) {
    const z = -5 - random() * 25;
    const { middle, halfWidth, height } = section(z);
    const side = random() < 0.5 ? -1 : 1;
    const rootStart: Vec3 = [
      middle + side * halfWidth * (0.55 + random() * 0.35),
      height * (0.72 + random() * 0.18),
      z,
    ];
    const reach = 0.8 + random() * 1.8;
    tube(
      rootStart,
      add(rootStart, [side * reach * 0.45, -reach, spread(0.25)]),
      [0.035, 0.008],
      WOOD,
      { vary: 0.25, folds: 5 },
    );
  }

  for (let discovery = 0; discovery < 14; discovery++) {
    caveDiscovery(sculpt);
  }
}

function cave(random: () => number, splats: Splat[]) {
  // The rock is seen from further off than the party, so it's laid on coarser.
  const rock = sculptor(random, splats, 280);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, CAVE);
  rockFloor(rock, CAVE);
  spikes(rock, CAVE);
  caveDetails(rock);
  const spot = ([x0, , z0]: Vec3): Vec3 => {
    const z = Math.max(-8.8, Math.min(2.2, z0 + (random() * 2 - 1) * 1.8));
    const { middle, halfWidth } = section(z);
    const limit = Math.max(1.8, halfWidth - 0.9);
    const x = middle + Math.max(-limit, Math.min(limit, x0 + (random() * 2 - 1) * 1.2));
    return [x, 0, z];
  };
  // Down the cave, along its middle.
  const scouts = scouting(() => {
    const z = -12 - random() * 22;
    const { middle } = section(z);
    return [middle + (random() - 0.5) * 3.2, 1.3 + random() * 2.2, z];
  });
  // Subtle fissure light shaft high in the far tunnel.
  const shaftZ = -14 - random() * 14;
  const shaftSec = section(shaftZ);
  godRay(rock, {
    from: [shaftSec.middle + (random() - 0.5) * 1.6, shaftSec.height * 0.92, shaftZ],
    to: [shaftSec.middle + (random() - 0.5) * 2.4, 0.1, shaftZ + 2.5],
    colour: [0.42, 0.55, 0.8],
    width: 0.85,
    opacity: 0.032,
  });
  strays(people, () => spot([(random() * 2 - 1) * 2, 0, -8.5]));
  const places = [
    spot([-3.6, 0, 1.2]),
    spot([-1.2, 0, -1.8]),
    spot([1.2, 0, -4.8]),
    spot([3.6, 0, -7.2]),
  ] as const;
  const lights = party(people, places, { scouts });
  return { lights, partyAt: partyTorsoCentres(places), ambient: [0.006, 0.007, 0.014] as Vec3 };
}

export default cave satisfies SceneRecipe;
