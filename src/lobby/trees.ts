/* eslint-disable @typescript-eslint/no-magic-numbers */
import { inView, paintedBoulder, paintedRibbon, paintedTube, viewDist } from "./envSculpt";
import { palette } from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, hex, MOTION, normalize, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Woodland trees for the forest backdrop: tiered conifers, buttressed
 * broadleaves, scarred pale birches and gnarled deadwoods, painted with
 * distance-adaptive, form-aligned strokes.
 */

const NEEDLES = palette(["#1c3224", "#16281e", "#243c2c", "#2d4834"]);
export const BARK = palette(["#3a2c22", "#2e241e", "#483628", "#2a2622"]);
const BIRCH = hex("#c2beb2");

interface Planting {
  root: Vec3;
  tall: number;
  leaves: Vec3[] | undefined;
}

function pine(sculpt: Sculptor, { root, tall }: Planting) {
  const { random, spread, pick, shade, patch } = sculpt;
  const top = add(root, [spread(0.15), tall, spread(0.15)]);
  paintedTube(sculpt, {
    from: add(root, [0, -0.25, 0]),
    to: top,
    radii: [0.16 + tall * 0.014, 0.03],
    colour: pick(BARK),
    folds: 6,
    gradient: [0.72, 1.05],
  });
  const dist = viewDist(root);
  const tiers = dist > 26 ? 4 : 5 + Math.floor(random() * 2);
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / (tiers - 1);
    const y = root[1] + tall * (0.24 + t * 0.72);
    const radius = (1 - t * 0.76) * (1.45 + random() * 0.75);
    const boughs = dist > 26 ? 4 : 5 + Math.floor((1 - t) * 3);
    const tierShade = 0.78 + t * 0.42;
    for (let b = 0; b < boughs; b++) {
      const angle = ((b + (tier % 2) * 0.5) / boughs) * Math.PI * 2 + spread(0.25);
      const [outX, outZ] = [Math.cos(angle), Math.sin(angle)];
      if (outZ < -0.55) continue;
      patch(
        [root[0] + outX * radius * 0.52, y - radius * 0.12, root[2] + outZ * radius * 0.52],
        normalize([outX * 0.35, 0.9, outZ * 0.35]),
        normalize([outX, -0.35 - (1 - t) * 0.2, outZ]),
        [radius * (0.72 + random() * 0.2), radius * (0.34 + random() * 0.14)],
        scale(shade(pick(NEEDLES), 0.2), tierShade),
        0.92,
        random(),
        MOTION.still,
        true,
      );
    }
  }
}

function broadleaf(sculpt: Sculptor, { root, tall, leaves }: Planting) {
  const { random, spread, pick } = sculpt;
  const fork = add(root, [spread(0.55), tall * (0.44 + random() * 0.14), spread(0.35)]);
  const thick = 0.15 + tall * 0.026;
  const bark = pick(BARK);
  paintedTube(sculpt, {
    from: add(root, [0, -0.25, 0]),
    to: fork,
    radii: [thick * 1.45, thick],
    colour: bark,
    folds: 6,
    gradient: [0.7, 1.06],
  });
  const dist = viewDist(root);
  const boughs = dist > 26 ? 2 : 3 + Math.floor(random() * 2);
  for (let bough = 0; bough < boughs; bough++) {
    const angle = (bough / boughs) * Math.PI * 2 + spread(0.55);
    const reach = tall * (0.26 + random() * 0.18);
    const mid = add(fork, [
      Math.cos(angle) * reach * 0.55,
      tall * 0.16,
      Math.sin(angle) * reach * 0.35,
    ]);
    const end = add(fork, [
      Math.cos(angle) * reach,
      tall * (0.24 + random() * 0.22),
      Math.sin(angle) * reach * 0.55,
    ]);
    paintedRibbon(sculpt, {
      points: [fork, mid, end],
      radii: [thick * 0.68, thick * 0.2],
      colour: bark,
      around: dist > 24 ? 2 : 3,
      segments: 5,
    });
    if (!leaves) continue;
    const clumps = dist > 24 ? 1 : 2 + Math.floor(random() * 2);
    for (let clump = 0; clump < clumps; clump++) {
      const radius = 0.95 + random() * 0.75;
      paintedBoulder(sculpt, {
        centre: add(end, [spread(radius * 0.7), spread(radius * 0.45), spread(radius * 0.6)]),
        radii: [radius * 1.15, radius * (0.62 + random() * 0.25), radius],
        colour: pick(leaves),
        vary: 0.26,
        detail: dist > 24 ? 0.55 : 0.72,
        gradient: [1.2, 0.62],
      });
    }
  }
}

function birch(sculpt: Sculptor, { root, tall, leaves }: Planting) {
  const { random, spread, pick, patch } = sculpt;
  const lean: Vec3 = [spread(0.55), tall, spread(0.3)];
  paintedTube(sculpt, {
    from: add(root, [0, -0.2, 0]),
    to: add(root, lean),
    radii: [0.12, 0.05],
    colour: BIRCH,
    vary: 0.1,
    gradient: [0.82, 1.1],
  });
  for (let scar = 0; scar < 7; scar++) {
    const t = 0.1 + random() * 0.72;
    const angle = (random() - 0.5) * Math.PI * 0.9 + Math.PI * 0.5;
    const facing: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
    patch(
      add(add(root, scale(lean, t)), scale(facing, 0.11)),
      facing,
      [-Math.sin(angle), 0, Math.cos(angle)],
      [0.08, 0.024],
      hex("#1e1a18"),
      0.9,
      random(),
      MOTION.still,
      true,
    );
  }
  if (!leaves) return;
  const clumps = viewDist(root) > 24 ? 2 : 3;
  for (let clump = 0; clump < clumps; clump++) {
    const radius = 0.6 + random() * 0.5;
    paintedBoulder(sculpt, {
      centre: add(root, add(scale(lean, 0.72 + random() * 0.26), [spread(0.75), 0, spread(0.5)])),
      radii: [radius, radius * 1.25, radius],
      colour: pick(leaves),
      vary: 0.3,
      detail: 0.65,
      gradient: [1.18, 0.7],
    });
  }
}

function deadTree(sculpt: Sculptor, { root, tall }: Planting) {
  const { random, spread } = sculpt;
  const grey = hex("#4c4844");
  const top = add(root, [spread(0.45), tall * 0.72, spread(0.3)]);
  paintedTube(sculpt, {
    from: add(root, [0, -0.2, 0]),
    to: top,
    radii: [0.22 + tall * 0.018, 0.07],
    colour: grey,
    folds: 5,
    gradient: [0.74, 1.08],
  });
  const branch = ({
    from,
    reach,
    thick,
    forks,
  }: {
    from: Vec3;
    reach: number;
    thick: number;
    forks: number;
  }) => {
    const angle = random() * Math.PI * 2;
    const mid = add(from, [
      Math.cos(angle) * reach * 0.5,
      reach * 0.35,
      Math.sin(angle) * reach * 0.3,
    ]);
    const to = add(from, [
      Math.cos(angle) * reach,
      reach * (0.42 + random() * 0.55),
      Math.sin(angle) * reach * 0.5,
    ]);
    paintedRibbon(sculpt, {
      points: [from, mid, to],
      radii: [thick, thick * 0.38],
      colour: grey,
      around: forks > 0 ? 2 : 1,
      segments: 4,
      vary: 0.18,
    });
    if (forks > 0) {
      for (let twig = 0; twig < 2; twig++) {
        branch({ from: to, reach: reach * 0.58, thick: thick * 0.42, forks: forks - 1 });
      }
    }
  };
  for (let index = 0; index < 3; index++) {
    branch({
      from: add(root, [0, tall * (0.38 + random() * 0.32), 0]),
      reach: tall * 0.25,
      thick: 0.065,
      forks: 1,
    });
  }
}

const TREES = { pine, broadleaf, birch, deadTree };
type TreeKind = keyof typeof TREES;

function pickTree(random: () => number, mix: [TreeKind, number][]): TreeKind {
  const total = mix.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [kind, weight] of mix) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return "pine";
}

/** Plants a mixed woodland along both sides of the trail, adapting detail by distance. */
export function plantTrees(
  sculpt: Sculptor,
  {
    trail,
    ground,
    leaves,
  }: {
    trail: (z: number) => number;
    ground: (x: number, z: number) => number;
    leaves: Vec3[] | undefined;
  },
) {
  const { random } = sculpt;
  const mix: [TreeKind, number][] = [
    ["pine", random() * 3],
    ["broadleaf", random() * 3],
    ["birch", random()],
    ["deadTree", random() * 0.5],
  ];
  const count = 36 + Math.floor(random() * 16);
  for (let index = 0; index < count; index++) {
    const z = 3.2 - random() * 46;
    const side = index % 2 === 0 ? -1 : 1;
    const x = trail(z) + side * (2.5 + random() ** 1.45 * 13);
    if (!inView([x, 0, z], 4)) continue;
    TREES[pickTree(random, mix)](sculpt, {
      root: [x, ground(x, z), z],
      tall: 7.2 + random() * 7.8,
      leaves,
    });
  }
}
