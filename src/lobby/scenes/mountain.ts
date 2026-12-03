/* eslint-disable @typescript-eslint/no-magic-numbers */
import { partyTorsoCentres, shootingStars } from "../godRays";
import { party } from "../party";
import { BONE, fbm, palette, sculptor, SNOW, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { scouting } from "../sceneRecipe";
import { strays } from "../strays";
import type { SceneRecipe } from "../sceneRecipe";
import { hourOf, sky } from "../sky";
import type { Hour } from "../sky";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";

/*
 * A snowy mountain top, by day, at dusk or at night: the party trudging up
 * a narrow ridge of snow towards the summit cairn, rock breaking through
 * where it's steep, the peaks of the range below them, and snow blowing
 * past, gently or in a gale. Each mountain has its own ridge, its own range,
 * its own summit, and perhaps the northern lights.
 */

const NEAR = 8;
const FAR = -40;

const ROCK = palette(["#3a3a40", "#2c2c32", "#4a4646", "#24242a"]);
const AURORA = palette(["#3aff9a", "#5ad0ff", "#b05aff"]);

/** This ridge: where its crest runs, how high it is, and how high the snow lies across it. */
function ridgeOf(random: () => number) {
  const [first, second] = [random() * 6.3, random() * 6.3];
  const sway = 0.5 + random();
  const top = -14 - random() * 8;
  const crest = (z: number) =>
    Math.sin(z * 0.08 + first) * sway + Math.sin(z * 0.03 + second) * sway;
  /** How high the crest is at a depth: level where the party is, rising to the summit, falling beyond. */
  const rise = (z: number) => {
    const up = Math.max(0, -4 - z);
    return z > top ? up * 0.22 : (-4 - top) * 0.22 - (top - z) * 0.5;
  };
  const steep = 0.12 + random() * 0.1;
  const ground = (x: number, z: number) => {
    const out = Math.max(0, Math.abs(x - crest(z)) - 1.4);
    return (
      rise(z) -
      out * out * steep -
      out * 0.3 +
      (fbm([x * 0.4, 0, z * 0.4]) - 0.5) * Math.min(1, out) * 0.8
    );
  };
  return { crest, rise, ground, summit: top, steep };
}
type Ridge = ReturnType<typeof ridgeOf>;

const depthOf = (z: number) => (NEAR - z) / (NEAR - FAR);

/** The ridge's snow, with rock breaking through it where the slope is steep. */
function slopes({ random, spread, pick, shade, patch }: Sculptor, ridge: Ridge) {
  for (let index = 0; index < 48_000; index++) {
    const z = FAR + (NEAR - FAR) * random();
    const depth = depthOf(z);
    if (random() > 1 - depth * 0.82) continue;
    const x = ridge.crest(z) + spread(4 + random() ** 2 * 12);
    const y = ridge.ground(x, z);
    if (y < -14) continue;
    const slope = (ridge.ground(x + 0.1, z) - ridge.ground(x - 0.1, z)) / 0.2;
    const bare = Math.abs(slope) + (fbm([x * 0.9, y * 0.9, z * 0.9]) - 0.5) * 2.2 > 1.6;
    const size = (0.06 + random() * 0.08) * (0.34 + depth * 2.7);
    patch(
      [x, y, z],
      normalize([-slope + spread(0.3), 1, spread(0.3)]),
      [spread(0.4), slope, 1],
      [size * (2.2 + random() * 1.6), size * (0.4 + random() * 0.24)],
      shade(pick(bare ? ROCK : SNOW), bare ? 0.25 : 0.12),
      0.6 + random() * 0.35,
      random(),
    );
  }
}

/** The peaks of the range below, far off, snow on their tops and faces. */
function range({ random, spread, pick, shade, patch }: Sculptor, middle: number) {
  const peaks = Array.from({ length: 7 + Math.floor(random() * 5) }, () => ({
    x: middle + spread(70),
    z: -48 - random() * 32,
    top: -6 + random() * 14,
    steep: 0.7 + random() * 0.7,
  }));
  for (let index = 0; index < 16_000; index++) {
    const peak = pick(peaks);
    const x = peak.x + spread(26);
    const z = peak.z + spread(14);
    const fall = Math.hypot(x - peak.x, (z - peak.z) * 1.4);
    const y = peak.top - fall * peak.steep + (fbm([x * 0.2, 0, z * 0.2]) - 0.5) * 3;
    if (y < -24) continue;
    const snow = y > peak.top - 10 + fbm([x * 0.5, y * 0.3, 0]) * 6;
    const size = 0.5 + random() * 0.6;
    patch(
      [x, y, z],
      normalize([spread(1), 0.8, 0.6]),
      [spread(0.6), -1, 0],
      [size * 2.6, size * 0.5],
      shade(pick(snow ? SNOW : ROCK), 0.15),
      0.7 + random() * 0.25,
      random(),
    );
  }
}

/** The summit: a cairn of stones, a pole with tattered flags, and old bones in the snow. */
function summit({ random, spread, pick, ellipsoid, tube }: Sculptor, ridge: Ridge) {
  const z = ridge.summit + spread(1);
  const base: Vec3 = [ridge.crest(z), ridge.ground(ridge.crest(z), z), z];
  for (let stone = 0; stone < 16; stone++) {
    const layer = Math.floor(stone / 5);
    const radius = 0.22 - layer * 0.04 + random() * 0.08;
    const angle = random() * Math.PI * 2;
    const out = (0.4 - layer * 0.12) * random();
    ellipsoid(
      add(base, [Math.cos(angle) * out, layer * 0.28 + radius * 0.5, Math.sin(angle) * out]),
      [radius, radius * 0.6, radius],
      pick(ROCK),
      { vary: 0.3 },
    );
  }
  const pole = add(base, [0, 2.4 + random(), 0]);
  tube(base, pole, [0.035, 0.025], WOOD);
  const flags = [hex("#a02a20"), hex("#e0c040"), hex("#2a6ab0"), hex("#30a050"), hex("#e8e8e8")];
  const lean = random() < 0.5 ? -1 : 1;
  for (let flag = 0; flag < 4 + Math.floor(random() * 4); flag++) {
    const along = (flag + 0.5) * 0.45;
    const at = add(pole, [lean * along, -along * 0.5 - 0.15, 0]);
    ellipsoid(at, [0.13, 0.16, 0.01], pick(flags), {
      vary: 0.2,
      motion: MOTION.idle,
      phase: random(),
    });
  }
  tube(pole, add(pole, [lean * 3, -1.8, 0]), [0.006, 0.006], hex("#8a8070"));
  if (random() < 0.5) {
    const bones = add(base, [spread(2), 0.05, 1.5 + random()]);
    ellipsoid(add(bones, [0, 0.08, 0]), [0.1, 0.09, 0.11], BONE, { vary: 0.12 });
    tube(add(bones, [0.2, 0.02, 0]), add(bones, [0.7, 0.04, 0.2]), [0.03, 0.02], BONE);
  }
}

/** Boulders on the ridge, and a stunted tree, bent and frozen. */
function boulders({ random, spread, pick, ellipsoid, tube }: Sculptor, ridge: Ridge) {
  for (let index = 0; index < 18; index++) {
    const z = 4 - random() * 30;
    const x = ridge.crest(z) + (random() < 0.5 ? -1 : 1) * (1.6 + random() * 3);
    const radius = 0.25 + random() * 0.7;
    const at: Vec3 = [x, ridge.ground(x, z) + radius * 0.3, z];
    ellipsoid(at, [radius * 1.2, radius * 0.75, radius], pick(ROCK), { vary: 0.3 });
    ellipsoid(
      add(at, [0, radius * 0.6, 0]),
      [radius * 1.05, radius * 0.2, radius * 0.85],
      pick(SNOW),
      { vary: 0.1 },
    );
  }
  if (random() < 0.6) {
    const z = -2 - random() * 6;
    const x = ridge.crest(z) + (random() < 0.5 ? -1 : 1) * (2.2 + random());
    let at: Vec3 = [x, ridge.ground(x, z), z];
    const wind = random() < 0.5 ? -1 : 1;
    for (let bend = 0; bend < 5; bend++) {
      const next = add(at, [wind * (0.2 + bend * 0.12), 0.55 - bend * 0.06, spread(0.1)]);
      tube(at, next, [0.1 - bend * 0.016, 0.085 - bend * 0.016], hex("#3a3230"));
      at = next;
    }
  }
}

/** Snow blowing past, if it's snowing, and the northern lights across the sky some nights. */
function weather({ random, spread, speck }: Sculptor, ridge: Ridge, hour: Hour) {
  const heavy = random();
  for (let index = 0; index < (heavy < 0.2 ? 0 : heavy * 1500); index++) {
    const z = 6 - random() ** 1.5 * 34;
    speck(
      [ridge.crest(z) + spread(9) - 1.1, ridge.rise(z) + random() * 7, z],
      0.014 + random() * 0.014,
      [0.9, 0.92, 1],
      0.85,
      {
        motion: MOTION.snow,
        phase: random(),
        lit: true,
      },
    );
  }
  if (hour === "night" && random() < 0.45) {
    const colour = AURORA[Math.floor(random() * AURORA.length)] ?? AURORA[0];
    const [bend, high] = [random() * 6.3, 14 + random() * 6];
    for (let index = 0; index < 500; index++) {
      const t = random();
      const x = (t - 0.5) * 80;
      speck(
        [x, high + Math.sin(t * 9 + bend) * 3 + random() * 4, FAR - 18 + Math.sin(t * 5) * 8],
        [0.9, 2.4, 0.9],
        scale(colour, 0.05),
        0.5,
        {
          motion: MOTION.drift,
          phase: random(),
        },
      );
    }
  }
}

function mountain(random: () => number, splats: Splat[]) {
  const ridge = ridgeOf(random);
  const land = sculptor(random, splats, 240);
  const people = sculptor(random, splats, 900);
  slopes(land, ridge);
  range(land, ridge.crest(FAR));
  summit(land, ridge);
  boulders(land, ridge);
  const hour = hourOf(random);
  weather(land, ridge, hour);
  const overhead = sky(land, { middle: ridge.crest(FAR), far: FAR - 50, stars: 260, low: 4, hour });
  if (hour === "night") shootingStars(land, ridge.crest(FAR), FAR - 48);
  // Up the ridge ahead, and out over the drop either side.
  const scouts = scouting(() => {
    const z = -8 - random() * 14;
    return [ridge.crest(z) + (random() - 0.5) * 8, ridge.rise(z) + 1.2 + random() * 3, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    const x = ridge.crest(at) + (random() * 2 - 1) * 0.9;
    return [x, ridge.ground(x, at), at];
  };
  strays(people, () => spot(-9 - random() * 4));
  const places = [spot(1.6), spot(-1.2), spot(-4), spot(-6.8)] as const;
  const lights = party(people, places, { scouts, daylight: hour === "day" });
  if (overhead.light) lights.push(overhead.light);
  return {
    lights,
    partyAt: partyTorsoCentres(places),
    ambient: overhead.ambient ?? ([0.014, 0.017, 0.03] as Vec3),
    fog: 0.3,
    sky: overhead.colour,
    wind: 0.1 + random() * 0.9,
  };
}

export default mountain satisfies SceneRecipe;
