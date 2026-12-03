/* eslint-disable @typescript-eslint/no-magic-numbers */
import { paintedBoulder, paintedPanel, paintedRibbon, paintedTube } from "../envSculpt";
import { godRay, partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { rockFloor, rockWalls, spikes } from "../rock";
import type { Hollow, Section } from "../rock";
import { scouting } from "../sceneRecipe";
import type { SceneRecipe } from "../sceneRecipe";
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
import { add, hex, MOTION, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { strays } from "../strays";

/*
 * The party making their way down a cave by torchlight and the wizard's
 * wisp. Sculpted geological strata, arched rock ribs, crystal clusters,
 * hanging roots, reflective puddles and ancient relics frame the passage.
 */

const NEAR = 5;
const FAR = -46;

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
  ribs: true,
};

function caveDoor(sculpt: Sculptor, base: Vec3, side: -1 | 1) {
  const { random } = sculpt;
  const halfW = 0.55 + random() * 0.25;
  const height = 1.85 + random() * 0.45;
  for (const offset of [-halfW, halfW]) {
    paintedTube(sculpt, {
      from: add(base, [0, 0, offset]),
      to: add(base, [0, height, offset]),
      radii: [0.09, 0.085],
      colour: DARK_STEEL,
    });
  }
  paintedTube(sculpt, {
    from: add(base, [0, height, -halfW - 0.08]),
    to: add(base, [0, height, halfW + 0.08]),
    radii: [0.1, 0.1],
    colour: DARK_STEEL,
  });
  paintedPanel(sculpt, {
    centre: add(base, [side * 0.02, height * 0.5, 0]),
    axes: [
      [0, 0, 1],
      [0, 1, 0],
    ],
    size: [halfW * 0.9, height * 0.48],
    normal: [-side, 0, 0],
    colour: WOOD,
    grain: "up",
    vary: 0.18,
    rows: 5,
    cols: 4,
  });
  paintedBoulder(sculpt, {
    centre: add(base, [-side * 0.06, height * 0.48, 0]),
    radii: [0.055, 0.065, 0.065],
    colour: BRONZE,
  });
}

function caveDiscovery(sculpt: Sculptor, z: number) {
  const { random, spread, pick, patch, speck } = sculpt;
  const { middle, halfWidth } = section(z);
  const side = random() < 0.5 ? -1 : 1;
  const discoveries = ["torch", "door", "trap", "particles", "skeleton", "sword", "blood"] as const;

  switch (pick(discoveries)) {
    case "torch": {
      const at: Vec3 = [middle + side * (halfWidth - 0.16), 1.3 + random() * 1.5, z];
      paintedTube(sculpt, {
        from: add(at, [side * 0.16, -0.48, 0]),
        to: at,
        radii: [0.038, 0.028],
        colour: BRONZE,
        vary: 0.16,
      });
      paintedBoulder(sculpt, {
        centre: add(at, [0, 0.04, 0]),
        radii: [0.055, 0.05, 0.055],
        colour: DARK_STEEL,
      });
      const flameColour = pick([hex("#66d6ff"), hex("#b56cff"), hex("#62f4a5"), hex("#ff89c9")]);
      speck(add(at, [0, 0.18, 0]), 0.18, scale(flameColour, 0.35), 0.55);
      for (let index = 0; index < 16; index++) {
        speck(
          add(at, [spread(0.06), 0.12 + random() * 0.34, spread(0.06)]),
          [0.028, 0.048, 0.028],
          flameColour,
          0.78,
          { motion: MOTION.drift, phase: random() },
        );
      }
      break;
    }
    case "door": {
      caveDoor(sculpt, [middle + side * (halfWidth - 0.1), 0, z], side);
      break;
    }
    case "trap": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.55), 0.02, z];
      const radius = 0.34 + random() * 0.28;
      paintedBoulder(sculpt, {
        centre,
        radii: [radius, 0.022, radius * 0.65],
        colour: DARK_STEEL,
        vary: 0.12,
      });
      for (let spike = 0; spike < 6; spike++) {
        const angle = (spike / 6) * Math.PI * 2 + spread(0.3);
        const distance = (0.3 + random() * 0.65) * radius;
        const at = add(centre, [
          Math.cos(angle) * distance,
          0.02,
          Math.sin(angle) * distance * 0.65,
        ]);
        paintedTube(sculpt, {
          from: at,
          to: add(at, [spread(0.03), 0.18 + random() * 0.16, spread(0.03)]),
          radii: [0.022, 0.004],
          colour: STEEL,
          columns: 1,
        });
      }
      break;
    }
    case "particles": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.55), 0.6 + random() * 1.7, z];
      const colour = pick([hex("#75baff"), hex("#dc82ff"), hex("#72f0c1"), hex("#ffd66b")]);
      for (let index = 0; index < 16; index++) {
        speck(
          add(centre, [spread(0.55), spread(0.6), spread(0.55)]),
          0.02 + random() * 0.02,
          colour,
          0.8,
          { motion: MOTION.drift, phase: random() },
        );
      }
      break;
    }
    case "skeleton": {
      const base: Vec3 = [middle + spread(halfWidth * 0.55), 0.1, z];
      paintedBoulder(sculpt, {
        centre: add(base, [0, 0.68, 0]),
        radii: [0.12, 0.14, 0.11],
        colour: BONE,
        vary: 0.12,
      });
      paintedTube(sculpt, {
        from: add(base, [0, 0.56, 0]),
        to: add(base, [0, 0.2, 0]),
        radii: [0.04, 0.03],
        colour: BONE,
      });
      paintedTube(sculpt, {
        from: add(base, [-0.08, 0.48, 0]),
        to: add(base, [-0.36, 0.2, spread(0.12)]),
        radii: [0.028, 0.018],
        colour: BONE,
      });
      paintedTube(sculpt, {
        from: add(base, [0.08, 0.48, 0]),
        to: add(base, [0.36, 0.2, spread(0.12)]),
        radii: [0.028, 0.018],
        colour: BONE,
      });
      paintedTube(sculpt, {
        from: add(base, [-0.08, 0.2, 0]),
        to: add(base, [-0.32, 0.02, 0.18]),
        radii: [0.034, 0.018],
        colour: BONE,
      });
      paintedTube(sculpt, {
        from: add(base, [0.08, 0.2, 0]),
        to: add(base, [0.32, 0.02, -0.18]),
        radii: [0.034, 0.018],
        colour: BONE,
      });
      break;
    }
    case "sword": {
      const base: Vec3 = [middle + spread(halfWidth * 0.55), 0.05, z];
      const bladeTip = add(base, [0.68 + random() * 0.22, 0.1, spread(0.18)]);
      paintedTube(sculpt, {
        from: base,
        to: bladeTip,
        radii: [0.022, 0.008],
        colour: STEEL,
        columns: 1,
      });
      paintedTube(sculpt, {
        from: add(base, [-0.12, 0, -0.04]),
        to: add(base, [0.12, 0, 0.04]),
        radii: [0.026, 0.024],
        colour: GOLD,
      });
      paintedTube(sculpt, {
        from: add(base, [-0.16, -0.04, -0.02]),
        to: add(base, [-0.24, 0.02, 0.02]),
        radii: [0.028, 0.02],
        colour: DARK_LEATHER,
      });
      break;
    }
    case "blood": {
      const centre: Vec3 = [middle + spread(halfWidth * 0.55), 0.02, z];
      const radius = 0.26 + random() * 0.42;
      const blood = pick([hex("#7a1717"), hex("#981f1f"), hex("#5e1218")]);
      for (let index = 0; index < 8; index++) {
        const angle = (index / 8) * Math.PI * 2 + spread(0.35);
        const distance = random() * radius * 0.65;
        patch(
          add(centre, [Math.cos(angle) * distance, 0, Math.sin(angle) * distance * 0.6]),
          [0, 1, 0],
          [Math.cos(angle), 0, Math.sin(angle)],
          [radius * 0.55, radius * 0.28],
          blood,
          0.78,
          random(),
          MOTION.still,
          true,
        );
      }
      break;
    }
    default: {
      break;
    }
  }
}

function caveDetails(sculpt: Sculptor) {
  const { random, spread, pick, patch, speck } = sculpt;
  const crystalColours = [hex("#66a0cc"), hex("#9878cc"), hex("#68c4b4"), hex("#c4b278")];

  for (let cluster = 0; cluster < 10; cluster++) {
    const z = 1.5 - cluster * 2.8 - random() * 1.8;
    const { middle, halfWidth } = section(z);
    const side = cluster % 2 === 0 ? -1 : 1;
    const base: Vec3 = [middle + side * (halfWidth - 1 - random() * 0.7), 0.02, z];
    const crystal = pick(crystalColours);
    const count = 3 + Math.floor(random() * 3);
    speck(add(base, [0, 0.22, 0]), 0.34, scale(crystal, 0.16), 0.45);
    for (let index = 0; index < count; index++) {
      const tall = 0.22 + random() * 0.52;
      const offset: Vec3 = [spread(0.18), 0, spread(0.18)];
      const tip = add(base, add(offset, [spread(0.14), tall, spread(0.14)]));
      paintedTube(sculpt, {
        from: add(base, offset),
        to: tip,
        radii: [0.032 + random() * 0.022, 0.005],
        colour: crystal,
        folds: 5,
        vary: 0.16,
        gradient: [0.75, 1.35],
      });
      speck(tip, 0.024, scale(crystal, 1.4), 0.85);
    }
  }

  for (let cluster = 0; cluster < 8; cluster++) {
    const z = 1.2 - cluster * 3.2 - random() * 2;
    const { middle, halfWidth } = section(z);
    const centre: Vec3 = [middle + spread(halfWidth * 0.68), 0.015, z];
    const count = 2 + Math.floor(random() * 3);
    const cap = pick([hex("#8a5838"), hex("#aa8258"), hex("#64784a"), hex("#967288")]);
    for (let index = 0; index < count; index++) {
      const at = add(centre, [spread(0.3), 0, spread(0.3)]);
      const height = 0.06 + random() * 0.12;
      paintedTube(sculpt, {
        from: at,
        to: add(at, [0, height, 0]),
        radii: [0.018, 0.022],
        colour: BONE,
        columns: 1,
      });
      paintedBoulder(sculpt, {
        centre: add(at, [0, height + 0.022, 0]),
        radii: [0.06 + random() * 0.03, 0.026, 0.06 + random() * 0.03],
        colour: cap,
        vary: 0.2,
        detail: 0.8,
      });
    }
  }

  for (let pool = 0; pool < 5; pool++) {
    const z = -2.5 - pool * 4.8 - random() * 2.5;
    const { middle, halfWidth } = section(z);
    const centre: Vec3 = [middle + spread(halfWidth * 0.42), 0.024, z];
    const radius = 0.35 + random() * 0.6;
    for (let index = 0; index < 7; index++) {
      const angle = (index / 7) * Math.PI * 2 + spread(0.3);
      const dist = random() * radius * 0.55;
      patch(
        add(centre, [Math.cos(angle) * dist, 0, Math.sin(angle) * dist * 0.55]),
        [0, 1, 0],
        [1, 0, spread(0.25)],
        [radius * 0.72, radius * 0.36],
        pick([hex("#2a445c"), hex("#3c5e7a"), hex("#5e7680")]),
        0.52,
        random(),
        MOTION.still,
        true,
      );
    }
  }

  for (let root = 0; root < 8; root++) {
    const z = -4 - root * 3.1 - random() * 1.8;
    const { middle, halfWidth, height } = section(z);
    const side = root % 2 === 0 ? -1 : 1;
    const start: Vec3 = [
      middle + side * halfWidth * (0.52 + random() * 0.35),
      height * (0.76 + random() * 0.16),
      z,
    ];
    const reach = 0.95 + random() * 1.75;
    paintedRibbon(sculpt, {
      points: [
        start,
        add(start, [side * reach * 0.18, -reach * 0.52, spread(0.2)]),
        add(start, [side * reach * 0.42, -reach, spread(0.28)]),
      ],
      radii: [0.04, 0.008],
      colour: WOOD,
      around: 2,
      segments: 6,
      vary: 0.22,
      gradient: [0.7, 1.1],
    });
  }

  for (let discovery = 0; discovery < 8; discovery++) {
    caveDiscovery(sculpt, 0.5 - discovery * 3.5 - random() * 2.2);
  }
}

function cave(random: () => number, splats: Splat[]) {
  const rock = sculptor(random, splats, 280);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, CAVE);
  rockFloor(rock, CAVE, 16);
  spikes(rock, CAVE);
  caveDetails(rock);
  const spot = ([x0, , z0]: Vec3): Vec3 => {
    const z = Math.max(-8.8, Math.min(2.2, z0 + (random() * 2 - 1) * 1.8));
    const { middle, halfWidth } = section(z);
    const limit = Math.max(1.8, halfWidth - 0.9);
    const x = middle + Math.max(-limit, Math.min(limit, x0 + (random() * 2 - 1) * 1.2));
    return [x, 0, z];
  };
  const scouts = scouting(() => {
    const z = -12 - random() * 22;
    const { middle } = section(z);
    return [middle + (random() - 0.5) * 3.2, 1.3 + random() * 2.2, z];
  });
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
