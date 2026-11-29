/* eslint-disable @typescript-eslint/no-magic-numbers */
import { party } from "../party";
import { BONE, fbm, palette, sculptor } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { scouting } from "../sceneRecipe";
import nightSky from "../sky";
import type { SceneRecipe } from "../sceneRecipe";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";

/*
 * A forest at night: the party following a trail between the trees by
 * torchlight and the moon, fireflies blinking in the undergrowth around them.
 * Each forest has its own trail, its own mix of pines, broadleaves, birches
 * and dead trees, and its own moon, or none behind the clouds.
 */

const NEAR = 8;
const FAR = -46;

const EARTH = palette(["#3a2e22", "#2c241c", "#4a3a28", "#262018"]);
const MOSS = palette(["#26361e", "#1e2a1a", "#34402a", "#2a2c1c", "#3a3424"]);
const NEEDLES = palette(["#1c3024", "#18281e", "#24382a"]);
const LEAVES = palette(["#22381e", "#2c4222", "#1a2e1c", "#36462a"]);
const BARK = palette(["#3a2c22", "#2e241e", "#463628", "#2a2622"]);
const BIRCH = hex("#b8b4a8");
const FIREFLY: Vec3 = [1.1, 1.3, 0.35];

/** The trail through this forest: where its middle is at a depth. */
function trailOf(random: () => number) {
  const [first, second] = [random() * 6.3, random() * 6.3];
  const sway = 0.6 + random() * 1.4;
  return (z: number) =>
    Math.sin(z * 0.09 + first) * sway + Math.sin(z * 0.037 + second) * sway * 1.2 - 0.002 * z * z;
}
type Trail = ReturnType<typeof trailOf>;

/** How high the ground is: flat along the trail, rising into banks and hollows either side. */
function groundOf(trail: Trail) {
  return (x: number, z: number) => {
    const away = Math.abs(x - trail(z));
    const bank = Math.min(1, Math.max(0, (away - 1.3) / 7));
    return bank * (fbm([x * 0.11, 0.5, z * 0.11]) - 0.3) * 3.2;
  };
}
type Ground = ReturnType<typeof groundOf>;

const depthOf = (z: number) => (NEAR - z) / (NEAR - FAR);

/** The forest floor: earth along the trail, moss and leaf litter either side. */
function forestFloor(
  { random, spread, pick, shade, patch }: Sculptor,
  trail: Trail,
  ground: Ground,
) {
  for (let index = 0; index < 46_000; index++) {
    const z = FAR + (NEAR - FAR) * random();
    const depth = depthOf(z);
    if (random() > 1 - depth * 0.86) continue;
    const x = trail(z) + spread(14 + depth * 8);
    const onTrail = Math.abs(x - trail(z)) < 1.1 + fbm([x, 0, z]) * 0.9;
    const y = ground(x, z);
    const size = (0.06 + random() * 0.08) * (0.34 + depth * 2.9);
    patch(
      [x, y + spread(0.02), z],
      normalize([spread(0.3), 1, spread(0.3)]),
      onTrail ? [0, 0, 1] : [spread(1), 0, spread(1)],
      [size * (2.2 + random() * 1.6), size * (0.4 + random() * 0.24)],
      shade(pick(onTrail || random() < 0.3 ? EARTH : MOSS), 0.3),
      0.6 + random() * 0.35,
      random(),
    );
  }
}

/** A pine: a straight trunk under tiers of needled cones, narrowing to the top. */
function pine(sculpt: Sculptor, root: Vec3, tall: number) {
  const { random, pick, tube } = sculpt;
  const top = add(root, [0, tall, 0]);
  tube(add(root, [0, -0.2, 0]), top, [0.08 * tall ** 0.8 * 0.3, 0.03], pick(BARK), { folds: 7 });
  const tiers = 3 + Math.floor(random() * 3);
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / tiers;
    const from = add(root, [0, tall * (0.25 + t * 0.7), 0]);
    const spread = (1 - t * 0.75) * (1.3 + random() * 0.8);
    tube(
      add(from, [0, -tall * 0.04, 0]),
      add(from, [0, tall * 0.26, 0]),
      [spread, 0.02],
      pick(NEEDLES),
      {
        folds: 11,
        vary: 0.25,
      },
    );
  }
}

/** A broadleaf: a leaning trunk forking into boughs, each carrying clumps of leaves. */
function broadleaf(sculpt: Sculptor, root: Vec3, tall: number) {
  const { random, spread, pick, tube, ellipsoid } = sculpt;
  const fork = add(root, [spread(0.6), tall * (0.45 + random() * 0.15), spread(0.4)]);
  const thick = 0.12 + tall * 0.03;
  const bark = pick(BARK);
  tube(add(root, [0, -0.2, 0]), fork, [thick * 1.4, thick], bark, { folds: 6 });
  const boughs = 2 + Math.floor(random() * 3);
  for (let bough = 0; bough < boughs; bough++) {
    const angle = (bough / boughs) * Math.PI * 2 + spread(0.6);
    const reach = tall * (0.25 + random() * 0.2);
    const end = add(fork, [
      Math.cos(angle) * reach,
      tall * (0.2 + random() * 0.25),
      Math.sin(angle) * reach * 0.6,
    ]);
    tube(fork, end, [thick * 0.7, thick * 0.25], bark, { folds: 4 });
    const clumps = 2 + Math.floor(random() * 3);
    for (let clump = 0; clump < clumps; clump++) {
      const radius = 0.8 + random() * 0.8;
      ellipsoid(
        add(end, [spread(radius), spread(radius * 0.6), spread(radius)]),
        [radius, radius * (0.6 + random() * 0.3), radius],
        pick(LEAVES),
        { vary: 0.3 },
      );
    }
  }
}

/** A birch: pale and slender, marked with dark scars, with a light crown. */
function birch(sculpt: Sculptor, root: Vec3, tall: number) {
  const { random, spread, pick, tube, ellipsoid, patch } = sculpt;
  const lean: Vec3 = [spread(0.5), tall, spread(0.3)];
  tube(add(root, [0, -0.2, 0]), add(root, lean), [0.11, 0.05], BIRCH, { vary: 0.12 });
  for (let scar = 0; scar < 9; scar++) {
    const t = random() * 0.8;
    const angle = random() * Math.PI * 2;
    const facing: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
    patch(
      add(add(root, scale(lean, t)), scale(facing, 0.1)),
      facing,
      [0, 0.2, 0],
      [0.03, 0.08],
      hex("#1e1a18"),
      0.9,
    );
  }
  for (let clump = 0; clump < 4; clump++) {
    const radius = 0.5 + random() * 0.5;
    ellipsoid(
      add(root, add(scale(lean, 0.75 + random() * 0.25), [spread(0.8), 0, spread(0.6)])),
      [radius, radius * 1.3, radius],
      pick(LEAVES),
      {
        vary: 0.35,
      },
    );
  }
}

/** A dead tree: grey and bare, its branches forking twice. */
function deadTree(sculpt: Sculptor, root: Vec3, tall: number) {
  const { random, spread, tube } = sculpt;
  const grey = hex("#4a4642");
  const top = add(root, [spread(0.4), tall * 0.7, spread(0.3)]);
  tube(add(root, [0, -0.2, 0]), top, [0.2 + tall * 0.02, 0.07], grey, { folds: 5 });
  const branch = (from: Vec3, reach: number, thick: number, forks: number) => {
    const angle = random() * Math.PI * 2;
    const to = add(from, [
      Math.cos(angle) * reach,
      reach * (0.4 + random() * 0.6),
      Math.sin(angle) * reach * 0.5,
    ]);
    tube(from, to, [thick, thick * 0.4], grey, { vary: 0.2 });
    if (forks > 0) {
      for (let twig = 0; twig < 2; twig++) branch(to, reach * 0.55, thick * 0.4, forks - 1);
    }
  };
  for (let index = 0; index < 4; index++) {
    branch(add(root, [0, tall * (0.35 + random() * 0.35), 0]), tall * 0.25, 0.06, 2);
  }
}

const TREES = { pine, broadleaf, birch, deadTree };
type TreeKind = keyof typeof TREES;

/** This forest's mix of trees: how likely each kind is. */
function mixOf(random: () => number): [TreeKind, number][] {
  return [
    ["pine", random() * 3],
    ["broadleaf", random() * 3],
    ["birch", random()],
    ["deadTree", random() * 0.5],
  ];
}

function pickTree(random: () => number, mix: [TreeKind, number][]): TreeKind {
  const total = mix.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [kind, weight] of mix) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return "pine";
}

/** Trees on either side of the trail; those further off are laid on more coarsely. */
function trees(random: () => number, splats: Splat[], trail: Trail, ground: Ground) {
  const near = sculptor(random, splats, 16);
  const far = sculptor(random, splats, 6);
  const mix = mixOf(random);
  const count = 36 + Math.floor(random() * 24);
  for (let index = 0; index < count; index++) {
    const z = 5 - random() * 48;
    const side = random() < 0.5 ? -1 : 1;
    const x = trail(z) + side * (2.4 + random() ** 1.5 * 13);
    const root: Vec3 = [x, ground(x, z), z];
    const tall = 7 + random() * 8;
    TREES[pickTree(random, mix)](z < -14 ? far : near, root, tall);
  }
}

/** Ferns, bushes, fallen logs and rocks, and pale mushrooms that glow faintly. */
function undergrowth(sculpt: Sculptor, trail: Trail, ground: Ground) {
  const { random, spread, pick, patch, ellipsoid, tube, speck } = sculpt;
  const beside = (from: number, wide: number): Vec3 => {
    const z = 5 - random() * 30;
    const x = trail(z) + (random() < 0.5 ? -1 : 1) * (from + random() * wide);
    return [x, ground(x, z), z];
  };
  for (let index = 0; index < 34; index++) {
    const at = beside(1.4, 7);
    const fronds = 6 + Math.floor(random() * 6);
    for (let frond = 0; frond < fronds; frond++) {
      const angle = (frond / fronds) * Math.PI * 2 + spread(0.3);
      const out: Vec3 = [Math.cos(angle), 0.55 + random() * 0.4, Math.sin(angle)];
      const long = 0.25 + random() * 0.25;
      patch(
        add(at, scale(out, long)),
        normalize([out[0] * -0.4, 1, out[2] * -0.4]),
        out,
        [long, 0.07],
        pick(LEAVES),
        0.85,
      );
    }
  }
  for (let index = 0; index < 22; index++) {
    const radius = 0.3 + random() * 0.6;
    ellipsoid(
      add(beside(1.8, 9), [0, radius * 0.5, 0]),
      [radius * 1.3, radius * 0.8, radius],
      pick(LEAVES),
      { vary: 0.35 },
    );
  }
  for (let index = 0; index < 5; index++) {
    const at = add(beside(2, 8), [0, 0.2, 0]);
    const angle = random() * Math.PI;
    const long = 1.6 + random() * 2.4;
    const along: Vec3 = [Math.cos(angle) * long, 0, Math.sin(angle) * long];
    tube(add(at, scale(along, -0.5)), add(at, scale(along, 0.5)), [0.24, 0.2], pick(BARK), {
      folds: 5,
    });
    ellipsoid(add(at, [0, 0.18, 0]), [long * 0.35, 0.07, 0.2], pick(MOSS), { vary: 0.3 });
  }
  for (let index = 0; index < 16; index++) {
    const radius = 0.2 + random() * 0.5;
    ellipsoid(
      add(beside(1.5, 9), [0, radius * 0.35, 0]),
      [radius * 1.2, radius * 0.7, radius],
      hex("#4a4844"),
      { vary: 0.3 },
    );
  }
  const glow = pick([hex("#4ad8c8"), hex("#7ab4ff"), hex("#a8ff9a")]);
  for (let ring = 0; ring < 7; ring++) {
    const centre = beside(1.2, 5);
    for (let index = 0; index < 4 + Math.floor(random() * 5); index++) {
      const at = add(centre, [spread(0.35), 0, spread(0.35)]);
      const height = 0.04 + random() * 0.1;
      tube(at, add(at, [0, height, 0]), [0.012, 0.016], BONE, { vary: 0.2 });
      speck(add(at, [0, height + 0.015, 0]), [0.04, 0.014, 0.04], scale(glow, 0.5), 0.7);
    }
  }
}

/** Fireflies in the undergrowth and among the trees: each a spark and its haze, blinking together. */
function fireflies({ random, spread, speck }: Sculptor, trail: Trail, ground: Ground) {
  const count = 70 + Math.floor(random() * 140);
  const swarm = 0.4 + random() * 0.6;
  for (let index = 0; index < count; index++) {
    const z = 4 - random() * 32;
    const x = trail(z) + spread(3 + swarm * 7);
    const at: Vec3 = [x, ground(x, z) + 0.3 + random() * 2.4, z];
    const phase = random();
    speck(at, 0.018, FIREFLY, 1, { motion: MOTION.firefly, phase });
    speck(at, 0.12, scale(FIREFLY, 0.12), 0.6, { motion: MOTION.firefly, phase });
  }
}

/** Mist hanging low over the ground, only seen where light falls on it. */
function mist({ random, spread, speck }: Sculptor, trail: Trail, ground: Ground) {
  for (let index = 0; index < 220; index++) {
    const z = 3 - random() * 36;
    const x = trail(z) + spread(9);
    speck(
      [x, ground(x, z) + random() * 0.6, z],
      [0.5 + random() * 0.5, 0.12, 0.5],
      [0.12, 0.13, 0.16],
      0.12,
      {
        motion: MOTION.drift,
        phase: random(),
        lit: true,
      },
    );
  }
}

function forest(random: () => number, splats: Splat[]) {
  const trail = trailOf(random);
  const ground = groundOf(trail);
  const land = sculptor(random, splats, 260);
  const people = sculptor(random, splats, 900);
  forestFloor(land, trail, ground);
  trees(random, splats, trail, ground);
  undergrowth(land, trail, ground);
  mist(land, trail, ground);
  fireflies(land, trail, ground);
  const moon = nightSky(land, { middle: trail(FAR), far: FAR });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.4;
    return [trail(at) + (random() * 2 - 1) * 1.3, 0, at];
  };
  // Among the trees ahead, over the trail.
  const scouts = scouting(() => {
    const z = -9 - random() * 20;
    return [trail(z) + (random() - 0.5) * 6, 1.2 + random() * 2.4, z];
  });
  const lights = party(people, [spot(1.2), spot(-1.8), spot(-4.8), spot(-7.4)], { scouts });
  if (moon) lights.push(moon);
  return { lights, ambient: [0.008, 0.011, 0.022] as Vec3, fog: 0.8 };
}

export default forest satisfies SceneRecipe;
