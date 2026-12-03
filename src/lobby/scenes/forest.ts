/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  inView,
  NEAR_CLIP_Z,
  paintedBoulder,
  paintedTube,
  perspectiveDepths,
  viewDist,
  viewHalfWidth,
} from "../envSculpt";
import { godRay, partyTorsoCentres, shootingStars } from "../godRays";
import { party } from "../party";
import { scouting } from "../sceneRecipe";
import type { SceneRecipe } from "../sceneRecipe";
import { BONE, fbm, palette, sculptor, SNOW } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { hourOf, sky } from "../sky";
import type { Hour } from "../sky";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { strays } from "../strays";
import { BARK, plantTrees } from "../trees";

/*
 * A forest: the party following a winding trail between gnarled oaks,
 * tiered pines, pale birches and deadwoods, by day, dusk or night, with
 * lush fern fans, mossy fallen logs, glowing mushrooms, fireflies and
 * slanted canopy light shafts.
 */

const FAR = -46;

const EARTH = palette(["#3a2e22", "#2c241c", "#4a3a28", "#262018"]);
const MOSS = palette(["#26361e", "#1e2a1a", "#34402a", "#2a2c1c", "#3a3424"]);
const LEAVES = palette(["#22381e", "#2c4422", "#1a2e1c", "#384a2a"]);
const AUTUMN = palette(["#8e3a14", "#b25e18", "#6e2210", "#bc8622", "#7e4a1a", "#5c2a14"]);
const FIREFLIES: Vec3[] = [
  [1.1, 1.3, 0.35],
  [0.4, 0.9, 1.4],
  [1.4, 0.5, 0.9],
  [1.5, 0.9, 0.3],
];

interface Season {
  leaves: Vec3[] | undefined;
  ground: Vec3[];
  covering: number;
  falling: { colour: Vec3[]; size: Vec3; count: number } | undefined;
}

function seasonOf(random: () => number): Season {
  const roll = random();
  if (roll < 0.4) return { leaves: LEAVES, ground: MOSS, covering: 0, falling: undefined };
  if (roll < 0.8) {
    return {
      leaves: AUTUMN,
      ground: AUTUMN,
      covering: 0.35,
      falling: { colour: AUTUMN, size: [0.055, 0.014, 0.045], count: 160 + random() * 220 },
    };
  }
  return {
    leaves: undefined,
    ground: SNOW,
    covering: 0.75,
    falling: { colour: [[0.9, 0.92, 1]], size: [0.018, 0.018, 0.018], count: 140 + random() * 340 },
  };
}

function trailOf(random: () => number) {
  const [first, second] = [random() * 6.3, random() * 6.3];
  const sway = 0.6 + random() * 1.4;
  return (z: number) =>
    Math.sin(z * 0.09 + first) * sway + Math.sin(z * 0.037 + second) * sway * 1.2 - 0.002 * z * z;
}
type Trail = ReturnType<typeof trailOf>;

function groundOf(trail: Trail) {
  return (x: number, z: number) => {
    const away = Math.abs(x - trail(z));
    const bank = Math.min(1, Math.max(0, (away - 1.3) / 7));
    return bank * (fbm([x * 0.11, 0.5, z * 0.11]) - 0.3) * 3.2;
  };
}
type Ground = ReturnType<typeof groundOf>;
interface Land {
  trail: Trail;
  ground: Ground;
}

function forestFloor(
  { random, spread, pick, shade, patch }: Sculptor,
  { trail, ground }: Land,
  season: Season,
) {
  const depths = perspectiveDepths(NEAR_CLIP_Z, FAR, 0.058);
  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? FAR;
    const stepZ = Math.max(0.24, Math.abs(z - nextZ));
    const dist = viewDist([trail(z), 0, z]);
    const halfSpan = Math.min(22, viewHalfWidth(z, 2.5));
    const cols = Math.max(
      14,
      Math.min(34, Math.round((halfSpan * 2) / Math.max(0.32, dist * 0.06))),
    );
    const stepX = (halfSpan * 2) / cols;
    const stagger = (row % 2) * 0.5;
    const center = trail(z);

    for (let col = 0; col < cols; col++) {
      const u = (col + stagger + spread(0.22)) / cols;
      const x = center + (u - 0.5) * halfSpan * 2;
      const pz = z + spread(stepZ * 0.24);
      if (!inView([x, 0, pz], 3)) continue;

      const away = Math.abs(x - trail(pz));
      const onTrail = away < 1.15 + fbm([x * 0.7, 0, pz * 0.7]) * 0.85;
      const y = ground(x, pz);
      const bankShade = onTrail ? 1.08 : 0.92 - Math.min(0.26, away * 0.015);
      const colour = pick(random() < (onTrail ? season.covering : 0.74) ? season.ground : EARTH);
      patch(
        [x, y + spread(0.02), pz],
        normalize([spread(0.22), 1, spread(0.22)]),
        onTrail ? [spread(0.18), 0, 1] : [spread(1), 0.08, spread(1)],
        [stepZ * (1.15 + random() * 0.35), stepX * (0.85 + random() * 0.25)],
        scale(shade(colour, 0.24), bankShade),
        0.86 + random() * 0.12,
        random(),
        MOTION.still,
        true,
      );
    }
  }
}

function undergrowth(sculpt: Sculptor, { trail, ground }: Land, season: Season) {
  const { random, spread, pick, patch, speck } = sculpt;
  const beside = (from: number, wide: number): Vec3 => {
    const z = 3.5 - random() * 28;
    const x = trail(z) + (random() < 0.5 ? -1 : 1) * (from + random() * wide);
    return [x, ground(x, z), z];
  };
  const leafy = season.leaves ?? SNOW;

  for (let index = 0; index < (season.leaves ? 26 : 0); index++) {
    const at = beside(1.4, 6.5);
    if (!inView(at, 2.5)) continue;
    const fronds = 5 + Math.floor(random() * 4);
    for (let frond = 0; frond < fronds; frond++) {
      const angle = (frond / fronds) * Math.PI * 2 + spread(0.3);
      const out: Vec3 = [Math.cos(angle), 0.52 + random() * 0.38, Math.sin(angle)];
      const long = 0.28 + random() * 0.26;
      patch(
        add(at, scale(out, long)),
        normalize([out[0] * -0.4, 1, out[2] * -0.4]),
        out,
        [long, 0.08],
        pick(leafy),
        0.88,
        random(),
        MOTION.still,
        true,
      );
    }
  }
  for (let index = 0; index < 18; index++) {
    const at = beside(1.8, 8.5);
    if (!inView(at, 3)) continue;
    const radius = 0.35 + random() * 0.55;
    paintedBoulder(sculpt, {
      centre: add(at, [0, radius * 0.45, 0]),
      radii: [radius * 1.3, radius * 0.78, radius],
      colour: pick(leafy),
      vary: 0.3,
      detail: 0.68,
      gradient: [1.18, 0.58],
    });
  }
  for (let index = 0; index < 5; index++) {
    const at = add(beside(2, 7.5), [0, 0.2, 0]);
    if (!inView(at, 3)) continue;
    const angle = random() * Math.PI;
    const long = 1.7 + random() * 2.3;
    const along: Vec3 = [Math.cos(angle) * long, 0, Math.sin(angle) * long];
    paintedTube(sculpt, {
      from: add(at, scale(along, -0.5)),
      to: add(at, scale(along, 0.5)),
      radii: [0.24, 0.2],
      colour: pick(BARK),
      folds: 5,
    });
    paintedBoulder(sculpt, {
      centre: add(at, [0, 0.19, 0]),
      radii: [long * 0.34, 0.08, 0.2],
      colour: pick(MOSS),
      vary: 0.26,
      detail: 0.7,
    });
  }
  for (let index = 0; index < 14; index++) {
    const at = beside(1.5, 8.5);
    if (!inView(at, 3)) continue;
    const radius = 0.24 + random() * 0.48;
    paintedBoulder(sculpt, {
      centre: add(at, [0, radius * 0.32, 0]),
      radii: [radius * 1.25, radius * 0.68, radius],
      colour: hex("#4a4844"),
      vary: 0.25,
      detail: 0.75,
      gradient: [1.12, 0.58],
    });
  }
  const glow = pick([hex("#4ad8c8"), hex("#7ab4ff"), hex("#a8ff9a")]);
  for (let ring = 0; ring < 6; ring++) {
    const centre = beside(1.3, 4.8);
    if (!inView(centre, 2.5)) continue;
    for (let index = 0; index < 4 + Math.floor(random() * 4); index++) {
      const at = add(centre, [spread(0.35), 0, spread(0.35)]);
      const height = 0.05 + random() * 0.1;
      paintedTube(sculpt, {
        from: at,
        to: add(at, [0, height, 0]),
        radii: [0.014, 0.018],
        colour: BONE,
        columns: 1,
      });
      speck(add(at, [0, height + 0.016, 0]), [0.045, 0.016, 0.045], scale(glow, 0.6), 0.8);
    }
  }
}

function fireflies({ random, spread, pick, speck }: Sculptor, { trail, ground }: Land) {
  const count = 55 + Math.floor(random() * 65);
  const colours = [pick(FIREFLIES), pick(FIREFLIES)].slice(0, random() < 0.25 ? 2 : 1);
  const swarm = 0.4 + random() * 0.6;
  for (let index = 0; index < count; index++) {
    const z = 3.5 - random() * 30;
    const x = trail(z) + spread(3 + swarm * 6.5);
    const at: Vec3 = [x, ground(x, z) + 0.3 + random() * 2.4, z];
    const phase = random();
    const colour = pick(colours);
    speck(at, 0.02, colour, 1, { motion: MOTION.firefly, phase });
    speck(at, 0.13, scale(colour, 0.14), 0.62, { motion: MOTION.firefly, phase });
  }
}

function falling(
  { random, spread, pick, speck }: Sculptor,
  { trail, ground }: Land,
  season: Season,
) {
  if (!season.falling) return;
  const { colour, size, count } = season.falling;
  for (let index = 0; index < count; index++) {
    const z = 4.2 - random() ** 1.45 * 32;
    const x = trail(z) + spread(10) - 1.5;
    speck([x, ground(x, z) + random() * 7, z], size, pick(colour), 0.9, {
      motion: MOTION.snow,
      phase: random(),
      lit: true,
    });
  }
}

function mist({ random, spread, speck }: Sculptor, { trail, ground }: Land) {
  for (let index = 0; index < 95; index++) {
    const z = 2.5 - random() * 34;
    const x = trail(z) + spread(8.5);
    speck(
      [x, ground(x, z) + random() * 0.65, z],
      [0.7 + random() * 0.65, 0.15, 0.65],
      [0.12, 0.13, 0.16],
      0.14,
      { motion: MOTION.drift, phase: random(), lit: true },
    );
  }
}

function forest(random: () => number, splats: Splat[]) {
  const trail = trailOf(random);
  const land: Land = { trail, ground: groundOf(trail) };
  const season = seasonOf(random);
  const hour: Hour = hourOf(random);
  const wind = random() ** 2 * 0.7;
  const painting = sculptor(random, splats, 260);
  const people = sculptor(random, splats, 900);
  forestFloor(painting, land, season);
  plantTrees(painting, { ...land, leaves: season.leaves });
  undergrowth(painting, land, season);
  mist(painting, land);
  falling(painting, land, season);
  if (hour !== "day" && season.leaves && random() < 0.75) fireflies(painting, land);
  const overhead = sky(painting, { middle: trail(FAR), far: FAR, hour });
  if (hour === "night") shootingStars(painting, trail(FAR), FAR);
  const rayColours: Record<Hour, Vec3> = {
    day: [1.2, 1.15, 0.85],
    dusk: [1.3, 0.72, 0.42],
    night: [0.45, 0.62, 0.95],
  };
  const slant = (random() < 0.5 ? -1 : 1) * (2.5 + random() * 2.5);
  for (let ray = 0; ray < 3; ray++) {
    const z = -6 - ray * 9 - random() * 5;
    const x = trail(z) + (random() - 0.5) * 6;
    godRay(painting, {
      from: [x - slant, 9 + random() * 3, z - 1],
      to: [x + slant * 0.4, land.ground(x, z), z + 1.5],
      colour: rayColours[hour],
      width: 0.9 + random() * 0.4,
      opacity: hour === "day" ? 0.035 : 0.045,
    });
  }
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.4;
    return [trail(at) + (random() * 2 - 1) * 1.3, 0, at];
  };
  const scouts = scouting(() => {
    const z = -9 - random() * 20;
    return [trail(z) + (random() - 0.5) * 6, 1.2 + random() * 2.4, z];
  });
  strays(people, () => spot(-10 - random() * 5));
  const places = [spot(1.2), spot(-1.8), spot(-4.8), spot(-7.4)] as const;
  const lights = party(people, places, { scouts, daylight: hour === "day" });
  if (overhead.light) lights.push(overhead.light);
  return {
    lights,
    partyAt: partyTorsoCentres(places),
    ambient: overhead.ambient ?? ([0.008, 0.011, 0.022] as Vec3),
    fog: 0.8,
    sky: overhead.colour,
    wind,
  };
}

export default forest satisfies SceneRecipe;
