/* eslint-disable @typescript-eslint/no-magic-numbers */
import { dragon } from "../dragon";
import { flame, TORCHLIGHT } from "../fire";
import { partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { rockFloor, rockWalls, spikes } from "../rock";
import type { Hollow, Section } from "../rock";
import { BONE, BRONZE, DARK_STEEL, GOLD, palette, sculptor, STEEL, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { scouting } from "../sceneRecipe";
import { strays } from "../strays";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";

/*
 * A dragon's lair: the party creeping into a great domed chamber heaped with
 * treasure, gold coins in drifts and mounds, gems, chests, crowns and arms
 * spilled over them, braziers burning either side, and the dragon asleep on
 * the greatest heap (dragon.ts). Each lair has its own heaps, its own spoils
 * and its own dragon.
 */

const NEAR = 8;
const FAR = -34;
/** The middle of the chamber, and how far it reaches either way. */
const CHAMBER = { z: -19, reach: 14 };

const COINS = palette(["#d8a840", "#b8862c", "#eac060", "#a07020", "#c89838"]);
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

/** The heaps of treasure: the greatest for the dragon, and lesser ones about it. */
function heapsOf(random: () => number): Heap[] {
  const heaps: Heap[] = [
    {
      at: [(random() - 0.5) * 6, 0, CHAMBER.z - random() * 3],
      radius: 4.5 + random() * 1.5,
      high: 1.4 + random() * 0.6,
    },
  ];
  for (let index = 0; index < 3 + Math.floor(random() * 4); index++) {
    const z = -8 - random() * 20;
    heaps.push({
      at: [section(z).middle + (random() - 0.5) * 14, 0, z],
      radius: 1.4 + random() * 2.6,
      high: 0.3 + random() * 0.9,
    });
  }
  return heaps;
}

/** How high the treasure is heaped at a point. */
function heapedAt(heaps: readonly Heap[], x: number, z: number) {
  let high = 0;
  for (const { at, radius, high: top } of heaps) {
    const t = 1 - ((x - at[0]) ** 2 + (z - at[2]) ** 2) / radius ** 2;
    if (t > 0) high = Math.max(high, top * t ** 1.5);
  }
  return high;
}

/** Coins over every heap, in strokes catching the light at all angles, and gems among them. */
function coins({ random, spread, pick, shade, patch, speck }: Sculptor, heaps: readonly Heap[]) {
  const area = heaps.map(({ radius }) => radius * radius);
  const total = area.reduce((sum, each) => sum + each, 0);
  for (let index = 0; index < 22_000; index++) {
    let roll = random() * total;
    const heap = heaps.find((_, at) => (roll -= area[at] ?? 0) <= 0) ?? heaps[0];
    if (!heap) return;
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * heap.radius;
    const x = heap.at[0] + Math.cos(angle) * distance;
    const z = heap.at[2] + Math.sin(angle) * distance;
    const y = heapedAt(heaps, x, z);
    const depth = (NEAR - z) / (NEAR - FAR);
    const size = (0.03 + random() * 0.03) * (0.5 + depth * 2);
    const slope = normalize([(x - heap.at[0]) / heap.radius, 1.2, (z - heap.at[2]) / heap.radius]);
    patch(
      [x, y, z],
      normalize(add(slope, [spread(0.7), spread(0.4), spread(0.7)])),
      [spread(1), 0, spread(1)],
      [size * 1.3, size],
      scale(shade(random() < 0.04 ? hex("#a8a8b0") : pick(COINS), 0.3), 1.2),
      0.85,
      random(),
    );
  }
  for (let index = 0; index < 160; index++) {
    const heap = pick(heaps);
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * heap.radius * 0.9;
    const x = heap.at[0] + Math.cos(angle) * distance;
    const z = heap.at[2] + Math.sin(angle) * distance;
    const gem = pick(GEMS);
    speck([x, heapedAt(heaps, x, z) + 0.02, z], 0.028, gem, 0.9, { lit: true });
    if (random() < 0.3) speck([x, heapedAt(heaps, x, z) + 0.03, z], 0.06, scale(gem, 0.12), 0.5);
  }
}

/** One of the spoils lying on the hoard, at a point on it. */
function spoil(sculpt: Sculptor, base: Vec3) {
  const { random, spread, pick, ellipsoid, tube, speck } = sculpt;
  const kinds = ["chest", "goblet", "crown", "sword", "shield", "skull", "helm"] as const;
  const at = (p: Vec3) => add(base, p);
  switch (pick(kinds)) {
    case "chest": {
      const wide = 0.35 + random() * 0.2;
      ellipsoid(at([0, 0.2, 0]), [wide, 0.2, wide * 0.62], WOOD, { vary: 0.2 });
      ellipsoid(at([0, 0.4, 0]), [wide * 0.98, 0.12, wide * 0.6], WOOD, { vary: 0.2 });
      for (const band of [-0.6, 0, 0.6]) {
        tube(
          at([band * wide, 0.02, -wide * 0.63]),
          at([band * wide, 0.48, -wide * 0.63]),
          [0.02, 0.02],
          GOLD,
        );
      }
      ellipsoid(at([0, 0.3, wide * 0.63]), [0.05, 0.06, 0.02], GOLD);
      for (let index = 0; index < 30; index++) {
        ellipsoid(
          at([spread(wide * 0.8), 0.42 + random() * 0.08, spread(wide * 0.5)]),
          [0.03, 0.008, 0.03],
          pick(COINS),
        );
      }
      break;
    }
    case "goblet": {
      tube(at([0, 0, 0]), at([0, 0.03, 0]), [0.06, 0.06], GOLD);
      tube(at([0, 0.03, 0]), at([0, 0.14, 0]), [0.015, 0.015], GOLD);
      tube(at([0, 0.14, 0]), at([0, 0.26, 0]), [0.03, 0.07], GOLD, { vary: 0.1 });
      speck(at([0, 0.2, 0.06]), 0.015, pick(GEMS), 0.9, { lit: true });
      break;
    }
    case "crown": {
      for (let index = 0; index < 18; index++) {
        const angle = (index / 18) * Math.PI * 2;
        const ring: Vec3 = [Math.cos(angle) * 0.13, 0.04, Math.sin(angle) * 0.13];
        ellipsoid(at(ring), [0.025, 0.035, 0.025], GOLD, { vary: 0.1 });
        if (index % 3 === 0) tube(at(ring), at(add(ring, [0, 0.1, 0])), [0.02, 0.003], GOLD);
      }
      speck(at([0, 0.05, 0.13]), 0.022, pick(GEMS), 0.9, { lit: true });
      break;
    }
    case "sword": {
      const tip = at([spread(0.15), -0.2, spread(0.15)]);
      const hilt = at([spread(0.1), 0.75 + random() * 0.2, spread(0.1)]);
      tube(tip, hilt, [0.008, 0.02], STEEL, { vary: 0.08 });
      tube(add(hilt, [-0.12, 0, 0]), add(hilt, [0.12, 0, 0]), [0.018, 0.018], GOLD);
      tube(hilt, add(hilt, [0, 0.16, 0]), [0.02, 0.02], hex("#3e2a1a"));
      ellipsoid(add(hilt, [0, 0.18, 0]), [0.03, 0.03, 0.03], GOLD);
      break;
    }
    case "shield": {
      ellipsoid(
        at([0, 0.3, 0]),
        [0.32, 0.32, 0.04],
        pick([hex("#7a1a1e"), hex("#1e2e6a"), STEEL]),
        { vary: 0.2 },
      );
      ellipsoid(at([0, 0.3, 0.04]), [0.06, 0.06, 0.03], BRONZE);
      break;
    }
    case "skull": {
      ellipsoid(at([0, 0.1, 0]), [0.1, 0.1, 0.12], BONE, { vary: 0.12 });
      ellipsoid(at([0, 0.04, 0.08]), [0.06, 0.04, 0.05], BONE, { vary: 0.12 });
      break;
    }
    default: {
      ellipsoid(at([0, 0.14, 0]), [0.14, 0.15, 0.15], DARK_STEEL);
      tube(at([-0.14, 0.18, 0]), at([0.14, 0.18, 0]), [0.025, 0.025], GOLD);
    }
  }
}

/** Bronze braziers burning on iron legs at the edge of the hoard; returns their lights, numbered from `first`. */
function braziers(sculpt: Sculptor, first: number): Light[] {
  const { random, ellipsoid, tube } = sculpt;
  const z = -9 - random() * 4;
  const { middle, halfWidth } = section(z);
  return [-1, 1].map((side, index) => {
    const at: Vec3 = [middle + side * (halfWidth * 0.55 + random()), 0, z - random() * 3];
    for (const leg of [0, 1, 2]) {
      const angle = (leg / 3) * Math.PI * 2;
      tube(
        add(at, [Math.cos(angle) * 0.35, 0, Math.sin(angle) * 0.35]),
        add(at, [0, 1, 0]),
        [0.03, 0.03],
        DARK_STEEL,
      );
    }
    ellipsoid(add(at, [0, 1.1, 0]), [0.42, 0.16, 0.42], BRONZE, { vary: 0.15 });
    flame(sculpt, add(at, [0, 1.25, 0]), first + index, 1.9);
    return {
      at: add(at, [0, 1.8, 0]),
      colour: scale(TORCHLIGHT, 1.3),
      reach: 11,
      period: 4 + random() * 2,
      scouts: [],
    };
  });
}

/** Light falling through a crack in the roof onto the hoard, dust drifting in it; returns its light. */
function shaft({ random, spread, speck }: Sculptor, under: Vec3): Light {
  const top = add(under, [0, 11, 0]);
  for (let index = 0; index < 160; index++) {
    const t = random();
    speck(add(top, [spread(0.4 + t), -t * 11, spread(0.4 + t)]), 0.015, [0.9, 0.85, 0.7], 0.6, {
      motion: MOTION.drift,
      phase: random(),
    });
  }
  speck(top, 0.6, [0.5, 0.48, 0.42], 0.7);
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
    strokes: { walls: 64_000, floor: 18_000 },
    bare: (x, z) => heapedAt(heaps, x, z) > 0.04,
  };
  const rock = sculptor(random, splats, 260);
  const fine = sculptor(random, splats, 420);
  const people = sculptor(random, splats, 900);
  rockWalls(rock, hollow);
  rockFloor(rock, hollow, 20);
  spikes(rock, hollow, { hanging: 14, rising: 4 });
  coins(rock, heaps);
  for (let index = 0; index < 34; index++) {
    const heap = fine.pick(heaps);
    const angle = random() * Math.PI * 2;
    const distance = (0.2 + random() * 0.8) * heap.radius;
    const x = heap.at[0] + Math.cos(angle) * distance;
    const z = heap.at[2] + Math.sin(angle) * distance;
    spoil(fine, [x, heapedAt(heaps, x, z) - 0.04, z]);
  }
  const [home] = heaps;
  const breath = dragon(rock, {
    at: home ? [home.at[0], home.high * 0.55, home.at[2]] : [0, 0, CHAMBER.z],
    turn: (random() - 0.5) * 1.4,
    size: 1.15 + random() * 0.35,
    // Now and then it's awake, and breathing at the party.
    prey: random() < 0.35 ? [section(-1).middle, 0.9, -1] : undefined,
  });
  const scene = braziers(fine, 0);
  scene.push({ ...breath, period: 5, scouts: [] });
  const hoard = home?.at ?? [0, 0, CHAMBER.z];
  scene.push(shaft(fine, add(hoard, [(random() - 0.5) * 3, 0, 2 + random() * 2])));
  // Out over the hoard.
  const scouts = scouting(() => {
    const z = -9 - random() * 16;
    return [section(z).middle + (random() - 0.5) * 10, 2 + random() * 3.5, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    return [section(at).middle + (random() * 2 - 1) * 2.6, 0, at];
  };
  strays(people, () => spot(-8 - random() * 4));
  const places = [spot(2.4), spot(0), spot(-2.6), spot(-5)] as const;
  const lights = party(people, places, {
    scouts,
    first: scene.length,
  });
  return {
    lights: [...scene, ...lights],
    partyAt: partyTorsoCentres(places),
    ambient: [0.014, 0.01, 0.006] as Vec3,
  };
}

export default lair satisfies SceneRecipe;
