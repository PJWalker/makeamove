/* eslint-disable @typescript-eslint/no-magic-numbers */
import { inView, paintedBoulder, paintedPanel, paintedTube, viewDist } from "../envSculpt";
import { dragon } from "../dragon";
import { flame, TORCHLIGHT } from "../fire";
import { godRay, partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { rockFloor, rockWalls, spikes } from "../rock";
import type { Hollow, Section } from "../rock";
import { scouting } from "../sceneRecipe";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { BONE, BRONZE, DARK_STEEL, GOLD, palette, sculptor, STEEL, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { strays } from "../strays";

/*
 * A dragon's lair: a monumental domed cavern with ancient ruined pillars
 * half-buried in gleaming terraced treasure mounds, sparkling gems, ornate
 * spoils, burning tripod braziers, a roof-crack shaft of light, and the
 * coiled dragon upon its greatest hoard.
 */

const NEAR = 5;
const FAR = -34;
const CHAMBER = { z: -19, reach: 14 };

const COINS = palette(["#dca83e", "#b8862c", "#f0c662", "#9a6b1e", "#c89636"]);
const GEMS = [hex("#e0202a"), hex("#20c040"), hex("#2a5aff"), hex("#c040ff"), hex("#f0f0ff")];

interface Heap {
  at: Vec3;
  radius: number;
  high: number;
}

function section(z: number): Section {
  const into = Math.max(0, 1 - Math.abs(z - CHAMBER.z) / CHAMBER.reach);
  const dome = Math.sqrt(1 - (1 - into) ** 2);
  const entrance = z > CHAMBER.z ? 1 : 0;
  return {
    middle: Math.sin(z * 0.08) * 0.8,
    halfWidth: Math.max(entrance * 4.2, 10 * dome) + 0.4,
    height: Math.max(entrance * 5.4, 12.5 * dome) + 0.3,
  };
}

function heapsOf(random: () => number): Heap[] {
  const heaps: Heap[] = [
    {
      at: [(random() - 0.5) * 6, 0, CHAMBER.z - random() * 3],
      radius: 4.5 + random() * 1.5,
      high: 1.4 + random() * 0.6,
    },
  ];
  for (let index = 0; index < 3 + Math.floor(random() * 4); index++) {
    const z = -8 - random() * 19;
    heaps.push({
      at: [section(z).middle + (random() - 0.5) * 14, 0, z],
      radius: 1.5 + random() * 2.5,
      high: 0.35 + random() * 0.85,
    });
  }
  return heaps;
}

function heapedAt(heaps: readonly Heap[], x: number, z: number) {
  let high = 0;
  for (const { at, radius, high: top } of heaps) {
    const t = 1 - ((x - at[0]) ** 2 + (z - at[2]) ** 2) / radius ** 2;
    if (t > 0) high = Math.max(high, top * t ** 1.5);
  }
  return high;
}

function coins({ random, spread, pick, shade, patch, speck }: Sculptor, heaps: readonly Heap[]) {
  for (const heap of heaps) {
    const dist = viewDist(heap.at);
    const step = Math.max(0.24, dist * 0.024);
    const rings = Math.max(4, Math.min(16, Math.round(heap.radius / step)));
    const ringStep = heap.radius / rings;

    for (let r = 0; r < rings; r++) {
      const rad = ((r + 0.5) / rings) * heap.radius;
      const circ = Math.PI * 2 * rad;
      const count = Math.max(6, Math.round(circ / (step * 1.1)));
      const arcStep = circ / count;
      const stagger = (r % 2) * 0.5;

      for (let i = 0; i < count; i++) {
        const angle = ((i + stagger + spread(0.18)) / count) * Math.PI * 2;
        const x = heap.at[0] + Math.cos(angle) * rad;
        const z = heap.at[2] + Math.sin(angle) * rad;
        if (!inView([x, 0, z], 3)) continue;
        const y = heapedAt(heaps, x, z);
        const slope = normalize([
          (x - heap.at[0]) / heap.radius,
          1.15,
          (z - heap.at[2]) / heap.radius,
        ]);
        const crestGlow = 0.78 + (1 - r / rings) * 0.44;
        const colour = random() < 0.05 ? hex("#b8bcc4") : pick(COINS);
        patch(
          [x, y, z],
          normalize(add(slope, [spread(0.45), spread(0.28), spread(0.45)])),
          [-Math.sin(angle), 0, Math.cos(angle)],
          [arcStep * (0.85 + random() * 0.25), ringStep * (0.85 + random() * 0.25)],
          scale(shade(colour, 0.24), crestGlow * 1.15),
          0.92,
          random(),
          MOTION.still,
          true,
        );
      }
    }
  }

  for (let index = 0; index < 75; index++) {
    const heap = pick(heaps);
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * heap.radius * 0.88;
    const x = heap.at[0] + Math.cos(angle) * distance;
    const z = heap.at[2] + Math.sin(angle) * distance;
    const y = heapedAt(heaps, x, z);
    const gem = pick(GEMS);
    speck([x, y + 0.025, z], 0.036, gem, 0.94, { lit: true });
    if (random() < 0.4) speck([x, y + 0.035, z], 0.085, scale(gem, 0.18), 0.58);
  }
}

function ruins(sculpt: Sculptor, paints: Hollow["wallPaints"]) {
  const { random, pick } = sculpt;
  const pillars = [
    [-6.2, -13],
    [6.4, -14],
    [-7.8, -22],
    [7.5, -23],
  ] as const;
  for (const [px, pz] of pillars) {
    if (random() < 0.25) continue;
    const z = pz + (random() - 0.5) * 2.5;
    const x = section(z).middle + px * (0.85 + random() * 0.25);
    const tall = 4.2 + random() * 4.5;
    const stone = pick(paints);
    paintedTube(sculpt, {
      from: [x, -0.2, z],
      to: [x, tall, z],
      radii: [0.58, 0.5],
      colour: stone,
      folds: 7,
      gradient: [0.65, 1.12],
    });
    paintedBoulder(sculpt, {
      centre: [x, 0.25, z],
      radii: [0.82, 0.35, 0.82],
      colour: scale(stone, 0.85),
      detail: 0.7,
    });
  }
}

function spoil(sculpt: Sculptor, base: Vec3) {
  const { random, spread, pick, speck } = sculpt;
  const kinds = ["chest", "goblet", "crown", "sword", "shield", "skull", "helm"] as const;
  const at = (p: Vec3) => add(base, p);
  switch (pick(kinds)) {
    case "chest": {
      const wide = 0.38 + random() * 0.18;
      paintedBoulder(sculpt, {
        centre: at([0, 0.2, 0]),
        radii: [wide, 0.2, wide * 0.62],
        colour: WOOD,
        vary: 0.18,
      });
      paintedBoulder(sculpt, {
        centre: at([0, 0.4, 0]),
        radii: [wide * 0.98, 0.12, wide * 0.6],
        colour: WOOD,
        vary: 0.18,
      });
      for (const band of [-0.6, 0, 0.6]) {
        paintedTube(sculpt, {
          from: at([band * wide, 0.02, wide * 0.62]),
          to: at([band * wide, 0.48, wide * 0.62]),
          radii: [0.024, 0.024],
          colour: GOLD,
          columns: 1,
        });
      }
      paintedBoulder(sculpt, {
        centre: at([0, 0.3, wide * 0.63]),
        radii: [0.055, 0.065, 0.025],
        colour: GOLD,
      });
      break;
    }
    case "goblet": {
      paintedTube(sculpt, {
        from: at([0, 0, 0]),
        to: at([0, 0.04, 0]),
        radii: [0.065, 0.06],
        colour: GOLD,
      });
      paintedTube(sculpt, {
        from: at([0, 0.04, 0]),
        to: at([0, 0.15, 0]),
        radii: [0.018, 0.018],
        colour: GOLD,
        columns: 1,
      });
      paintedTube(sculpt, {
        from: at([0, 0.15, 0]),
        to: at([0, 0.28, 0]),
        radii: [0.032, 0.075],
        colour: GOLD,
        vary: 0.1,
      });
      speck(at([0, 0.22, 0.065]), 0.02, pick(GEMS), 0.95, { lit: true });
      break;
    }
    case "crown": {
      paintedTube(sculpt, {
        from: at([0, 0.02, 0]),
        to: at([0, 0.11, 0]),
        radii: [0.14, 0.15],
        colour: GOLD,
        folds: 6,
        rings: 2,
        columns: 6,
      });
      speck(at([0, 0.07, 0.15]), 0.026, pick(GEMS), 0.95, { lit: true });
      break;
    }
    case "sword": {
      const tip = at([spread(0.15), -0.2, spread(0.15)]);
      const hilt = at([spread(0.1), 0.8 + random() * 0.2, spread(0.1)]);
      paintedTube(sculpt, { from: tip, to: hilt, radii: [0.01, 0.026], colour: STEEL, columns: 1 });
      paintedTube(sculpt, {
        from: add(hilt, [-0.14, 0, 0]),
        to: add(hilt, [0.14, 0, 0]),
        radii: [0.022, 0.022],
        colour: GOLD,
        columns: 1,
      });
      paintedTube(sculpt, {
        from: hilt,
        to: add(hilt, [0, 0.18, 0]),
        radii: [0.022, 0.02],
        colour: hex("#3e2a1a"),
        columns: 1,
      });
      paintedBoulder(sculpt, {
        centre: add(hilt, [0, 0.2, 0]),
        radii: [0.036, 0.036, 0.036],
        colour: GOLD,
      });
      break;
    }
    case "shield": {
      paintedPanel(sculpt, {
        centre: at([0, 0.32, 0]),
        axes: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        size: [0.32, 0.34],
        normal: [0, 0.2, 1],
        colour: pick([hex("#7a1a1e"), hex("#1e2e6a"), STEEL]),
        rows: 4,
        cols: 4,
        vary: 0.16,
      });
      paintedBoulder(sculpt, {
        centre: at([0, 0.32, 0.04]),
        radii: [0.07, 0.07, 0.035],
        colour: BRONZE,
      });
      break;
    }
    case "skull": {
      paintedBoulder(sculpt, {
        centre: at([0, 0.1, 0]),
        radii: [0.11, 0.11, 0.12],
        colour: BONE,
        vary: 0.12,
      });
      break;
    }
    default: {
      paintedBoulder(sculpt, {
        centre: at([0, 0.15, 0]),
        radii: [0.15, 0.16, 0.15],
        colour: DARK_STEEL,
      });
      paintedTube(sculpt, {
        from: at([-0.15, 0.19, 0.04]),
        to: at([0.15, 0.19, 0.04]),
        radii: [0.026, 0.026],
        colour: GOLD,
        columns: 1,
      });
    }
  }
}

function braziers(sculpt: Sculptor, first: number): Light[] {
  const { random } = sculpt;
  const z = -9 - random() * 4;
  const { middle, halfWidth } = section(z);
  return [-1, 1].map((side, index) => {
    const at: Vec3 = [middle + side * (halfWidth * 0.55 + random()), 0, z - random() * 3];
    for (const leg of [0, 1, 2]) {
      const angle = (leg / 3) * Math.PI * 2;
      paintedTube(sculpt, {
        from: add(at, [Math.cos(angle) * 0.36, 0, Math.sin(angle) * 0.36]),
        to: add(at, [0, 1.02, 0]),
        radii: [0.034, 0.03],
        colour: DARK_STEEL,
      });
    }
    paintedBoulder(sculpt, {
      centre: add(at, [0, 1.12, 0]),
      radii: [0.44, 0.17, 0.44],
      colour: BRONZE,
      vary: 0.15,
    });
    flame(sculpt, add(at, [0, 1.26, 0]), first + index, 1.9);
    return {
      at: add(at, [0, 1.8, 0]),
      colour: scale(TORCHLIGHT, 1.3),
      reach: 11,
      period: 4 + random() * 2,
      scouts: [],
    };
  });
}

function shaft(sculpt: Sculptor, under: Vec3): Light {
  const { random, spread, speck } = sculpt;
  const top = add(under, [0, 11, 0]);
  godRay(sculpt, {
    from: top,
    to: add(under, [0, 0.5, 0]),
    colour: [1, 0.9, 0.72],
    width: 1.3,
    opacity: 0.045,
  });
  for (let index = 0; index < 55; index++) {
    const t = random();
    speck(add(top, [spread(0.5 + t), -t * 10.5, spread(0.5 + t)]), 0.018, [0.95, 0.9, 0.75], 0.68, {
      motion: MOTION.drift,
      phase: random(),
    });
  }
  speck(top, 0.7, [0.6, 0.56, 0.48], 0.75);
  return {
    at: add(under, [0, 6, 0]),
    colour: scale([1, 0.88, 0.7], 2.4),
    reach: 13,
    period: 30,
    scouts: [],
  };
}

function lair(random: () => number, splats: Splat[]) {
  const heaps = heapsOf(random);
  const hollow: Hollow = {
    near: NEAR,
    far: FAR,
    section,
    wallPaints: palette(["#5a4a3a", "#4a3c32", "#3a302c", "#2e2826", "#6a563e"]),
    floorPaints: palette(["#4a3c2e", "#3a3028", "#2c2622"]),
    bare: (x, z) => heapedAt(heaps, x, z) > 0.04,
    ribs: true,
  };
  const rock = sculptor(random, splats, 260);
  const fine = sculptor(random, splats, 420);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, hollow);
  rockFloor(rock, hollow, 14);
  spikes(rock, hollow, { hanging: 12, rising: 4 });
  ruins(rock, hollow.wallPaints);
  coins(rock, heaps);
  for (let index = 0; index < 18; index++) {
    const heap = fine.pick(heaps);
    const angle = random() * Math.PI * 2;
    const distance = (0.2 + random() * 0.78) * heap.radius;
    const x = heap.at[0] + Math.cos(angle) * distance;
    const z = heap.at[2] + Math.sin(angle) * distance;
    spoil(fine, [x, heapedAt(heaps, x, z) - 0.04, z]);
  }
  const [home] = heaps;
  const breath = dragon(rock, {
    at: home ? [home.at[0], home.high * 0.55, home.at[2]] : [0, 0, CHAMBER.z],
    turn: (random() - 0.5) * 1.4,
    size: 1.15 + random() * 0.35,
    prey: random() < 0.35 ? [section(-1).middle, 0.9, -1] : undefined,
  });
  const scene = braziers(fine, 0);
  scene.push({ ...breath, period: 5, scouts: [] });
  const hoard = home?.at ?? [0, 0, CHAMBER.z];
  scene.push(shaft(fine, add(hoard, [(random() - 0.5) * 3, 0, 2 + random() * 2])));
  const scouts = scouting(() => {
    const z = -9 - random() * 16;
    return [section(z).middle + (random() - 0.5) * 10, 2 + random() * 3.5, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    return [section(at).middle + (random() - 0.5) * 5.2, 0, at];
  };
  strays(people, () => spot(-8 - random() * 4));
  const places = [spot(2.4), spot(0), spot(-2.6), spot(-5)] as const;
  const lights = party(people, places, { scouts, first: scene.length });
  return {
    lights: [...scene, ...lights],
    partyAt: partyTorsoCentres(places),
    ambient: [0.014, 0.01, 0.006] as Vec3,
  };
}

export default lair satisfies SceneRecipe;
