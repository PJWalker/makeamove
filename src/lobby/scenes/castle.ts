/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  inView,
  NEAR_CLIP_Z,
  paintedBoulder,
  paintedPanel,
  paintedRibbon,
  paintedTube,
  perspectiveDepths,
  viewDist,
} from "../envSculpt";
import { flame, TORCHLIGHT } from "../fire";
import { godRay, partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { scouting } from "../sceneRecipe";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { DARK_STEEL, GOLD, palette, sculptor, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { armour, strays } from "../strays";

/*
 * Inside a castle: the party on a grand stone stair between ashlar masonry
 * walls and pointed gothic vault ribs, lit by iron wall sconces, under
 * draped heraldic banners and past moonlit lancet windows.
 */

const FAR = -36;
const FOOT = 3;

const STONES = [
  palette(["#6a6460", "#5a5450", "#76706a", "#4e4a48"]),
  palette(["#6e6050", "#5e5244", "#7a6a58", "#52483e"]),
  palette(["#5a5e64", "#4c5056", "#686c70", "#42464c"]),
] as const;
const HOUSES = [
  [hex("#7a1a1e"), GOLD],
  [hex("#1e2e6a"), hex("#c8c0a8")],
  [hex("#1e4a2a"), GOLD],
  [hex("#4a1e5a"), hex("#c8c0a8")],
  [hex("#1a1a1e"), hex("#a01a1a")],
] as const;
const MOONGLOW: Vec3 = [0.35, 0.45, 0.78];

function stairOf(random: () => number) {
  const tread = 0.32 + random() * 0.28;
  const rise = tread * (0.28 + random() * 0.24);
  const way = random() < 0.7 ? 1 : -1;
  const bend = random() < 0.5 ? 0 : (random() < 0.5 ? -1 : 1) * (0.005 + random() * 0.008);
  const landings = Array.from({ length: 1 + Math.floor(random() * 2) }, (_, index) => ({
    from: -4 - index * 11 - random() * 5,
    long: 1.4 + random() * 1.6,
  }));
  const climbed = (z: number) => {
    let run = Math.max(0, FOOT - z);
    for (const { from, long } of landings) run -= Math.min(long, Math.max(0, from - z));
    return run;
  };
  return {
    rise,
    tread,
    halfWidth: 1.6 + random() ** 0.8 * 2.4,
    way,
    middle: (z: number) => bend * Math.max(0, FOOT - 1 - z) ** 2,
    wall: 6 + random() * 2,
    height: (z: number) => way * Math.floor(climbed(z) / tread) * rise,
    climbed,
  };
}
type Stair = ReturnType<typeof stairOf>;

function steps(
  { random, spread, pick, shade, patch }: Sculptor,
  stair: Stair,
  stone: (typeof STONES)[number],
  carpet?: readonly [Vec3, Vec3],
) {
  const carpetHalf = 0.5 + random() * 0.4;
  const depths = perspectiveDepths(NEAR_CLIP_Z, FAR, 0.036);
  let lastStepIndex = -999;

  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? FAR;
    const stepZ = Math.max(0.18, Math.abs(z - nextZ));
    const y = stair.height(z);
    const mid = stair.middle(z);
    const dist = viewDist([mid, y, z]);
    const width = stair.halfWidth * 2;
    const cols = Math.max(8, Math.min(22, Math.round(width / Math.max(0.22, dist * 0.045))));
    const stepX = width / cols;
    const stepIdx = Math.floor(stair.climbed(z) / stair.tread);
    const drawRiser = stepIdx !== lastStepIndex && z < FOOT;
    lastStepIndex = stepIdx;

    for (let col = 0; col < cols; col++) {
      const x = -stair.halfWidth + (col + 0.5) * stepX;
      const across = mid + x;
      const onCarpet = carpet !== undefined && Math.abs(x) < carpetHalf;
      const edging = onCarpet && Math.abs(x) > carpetHalf - Math.max(0.09, stepX * 0.45);
      const paint = onCarpet ? carpet[edging ? 1 : 0] : pick(stone);
      const worn = onCarpet ? 1 : 1 + 0.18 * Math.exp(-x * x);

      patch(
        [across, y + spread(0.008), z],
        [spread(0.06), 1, spread(0.06)],
        [1, 0, 0],
        [stepX * 0.82, Math.max(stair.tread * 0.55, stepZ * 0.72)],
        scale(shade(paint, onCarpet ? 0.06 : 0.1), worn),
        0.92,
        random(),
        MOTION.still,
        true,
      );

      if (drawRiser) {
        const riserZ = z + (stair.climbed(z) % stair.tread);
        patch(
          [across, y - stair.way * stair.rise * 0.5, riserZ],
          [0, 0, stair.way],
          [1, 0, 0],
          [stepX * 0.82, Math.max(0.06, stair.rise * 0.62)],
          scale(shade(paint, 0.08), 0.46),
          0.94,
          random(),
          MOTION.still,
          true,
        );
      }
    }
  }
}

function walls(sculpt: Sculptor, stair: Stair, stone: (typeof STONES)[number]) {
  const { random, spread, shade, patch, pick } = sculpt;
  const block = { high: 0.42 + random() * 0.14, long: 0.72 + random() * 0.3 };
  const depths = perspectiveDepths(NEAR_CLIP_Z, FAR, 0.056);

  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? FAR;
    const stepZ = Math.max(0.32, Math.abs(z - nextZ));
    const base = stair.height(z) - 0.35;
    const mid = stair.middle(z);
    const totalUp = stair.wall + 2.4;
    const dist = viewDist([mid, base + stair.wall * 0.5, z]);
    const courseStep = Math.max(block.high, dist * 0.048);
    const courses = Math.max(8, Math.min(20, Math.round(totalUp / courseStep)));
    const upStep = totalUp / courses;

    for (const side of [-1, 1]) {
      for (let c = 0; c < courses; c++) {
        const up = (c + 0.5) * upStep;
        const vault = Math.max(0, up - stair.wall) / 2.4;
        const angle = (vault * Math.PI) / 2;
        const x = mid + side * stair.halfWidth * Math.cos(angle);
        const y = base + Math.min(up, stair.wall) + Math.sin(angle) * stair.halfWidth * 0.72;
        const pz = z + ((c % 2) * 0.5 - 0.25) * stepZ;
        if (!inView([x, y, pz], 3)) continue;

        const blockHash =
          Math.abs(Math.sin(c * 12.9898 + Math.floor(pz / block.long) * 78.233) * 43_758.5453) % 1;
        const paint = stone[Math.floor(blockHash * stone.length)] ?? stone[0];
        const facing: Vec3 =
          vault > 0 ? [-Math.cos(angle) * side, -Math.sin(angle), 0] : [-side, 0, 0];
        const roof = 1 - 0.58 * Math.min(1, (y - base) / (stair.wall + 1.5));
        const bevel = 0.92 + blockHash * 0.16;
        patch(
          [x, y, pz],
          facing,
          [0, spread(0.04), 1],
          [stepZ * 0.84, upStep * 0.78],
          scale(shade(paint, 0.09), roof * 0.85 * bevel),
          0.92,
          random(),
          MOTION.still,
          true,
        );
      }
    }
  }

  const ribStone = pick(stone);
  for (let z = -1.5; z > FAR + 4; z -= 5.8) {
    const mid = stair.middle(z);
    const base = stair.height(z) - 0.2;
    const archTop = base + stair.wall + stair.halfWidth * 0.82;
    for (const side of [-1, 1]) {
      const px = mid + side * (stair.halfWidth - 0.12);
      paintedTube(sculpt, {
        from: [px, base, z],
        to: [px, base + stair.wall, z],
        radii: [0.18, 0.15],
        colour: scale(ribStone, 0.88),
        folds: 4,
        gradient: [0.75, 1.08],
      });
      const ribPts: Vec3[] = [];
      for (let i = 0; i <= 6; i++) {
        const a = ((i / 6) * Math.PI) / 2;
        ribPts.push([
          mid + side * (stair.halfWidth - 0.12) * Math.cos(a),
          base + stair.wall + Math.sin(a) ** 0.85 * (archTop - (base + stair.wall)),
          z,
        ]);
      }
      paintedRibbon(sculpt, {
        points: ribPts,
        radii: [0.16, 0.14],
        colour: scale(ribStone, 0.82),
        around: 3,
        segments: 8,
        gradient: [1, 0.68],
      });
    }
  }
}

function sconces(sculpt: Sculptor, stair: Stair, first: number): Light[] {
  const { random } = sculpt;
  const lights: Light[] = [];
  let side = random() < 0.5 ? -1 : 1;
  for (let z = -2 - random() * 3; lights.length < 3 && z > -26; z -= 5 + random() * 4) {
    const at: Vec3 = [
      stair.middle(z) + side * (stair.halfWidth - 0.2),
      stair.height(z) + 2.05 + random() * 0.35,
      z,
    ];
    paintedTube(sculpt, {
      from: add(at, [side * 0.2, -0.32, 0]),
      to: add(at, [0, -0.06, 0]),
      radii: [0.03, 0.024],
      colour: DARK_STEEL,
    });
    paintedBoulder(sculpt, { centre: at, radii: [0.075, 0.055, 0.075], colour: DARK_STEEL });
    paintedTube(sculpt, {
      from: add(at, [0, -0.2, 0]),
      to: add(at, [0, 0.12, 0]),
      radii: [0.032, 0.036],
      colour: WOOD,
    });
    flame(sculpt, add(at, [0, 0.15, 0]), first + lights.length, 1);
    lights.push({
      at: add(at, [0, 0.3, 0]),
      colour: scale(TORCHLIGHT, 0.9),
      reach: 6,
      period: 3 + random() * 2,
      scouts: [],
    });
    side = -side;
  }
  return lights;
}

function banners(sculpt: Sculptor, stair: Stair, [field, charge]: readonly [Vec3, Vec3]) {
  const { random, patch } = sculpt;
  for (let z = -1.5 - random() * 3; z > -28; z -= 4.2 + random() * 3.5) {
    if (random() < 0.28) continue;
    const side = random() < 0.5 ? -1 : 1;
    const x = stair.middle(z) + side * (stair.halfWidth - 0.1);
    const top = stair.height(z) + stair.wall - 0.5 - random() * 0.9;
    const long = 1.9 + random() * 1.2;
    paintedTube(sculpt, {
      from: [x, top, z - 0.52],
      to: [x, top, z + 0.52],
      radii: [0.028, 0.028],
      colour: GOLD,
    });
    paintedPanel(sculpt, {
      centre: [x, top - long * 0.5, z],
      axes: [
        [0, 0, 1],
        [0, 1, 0],
      ],
      size: [0.42, long * 0.5],
      normal: [-side, 0, 0],
      colour: field,
      folds: 3,
      rows: 6,
      cols: 5,
      vary: 0.08,
      gradient: [1.08, 0.8],
    });
    const embX = x - side * 0.04;
    const embY = top - long * 0.44;
    patch(
      [embX, embY, z],
      [-side, 0, 0],
      [0, 1, 0],
      [long * 0.2, 0.08],
      charge,
      0.95,
      0,
      MOTION.still,
      true,
    );
    patch(
      [embX, embY, z],
      [-side, 0, 0],
      [0, 0, 1],
      [0.22, 0.07],
      charge,
      0.95,
      0,
      MOTION.still,
      true,
    );
    patch(
      [embX, top - long + 0.06, z],
      [-side, 0, 0],
      [0, 0, 1],
      [0.42, 0.045],
      charge,
      0.92,
      0,
      MOTION.still,
      true,
    );
  }
}

function windows(sculpt: Sculptor, stair: Stair) {
  const { random, spread, speck } = sculpt;
  const side = random() < 0.5 ? -1 : 1;
  for (let z = -3 - random() * 3.5; z > -30; z -= 6 + random() * 4.5) {
    const x = stair.middle(z) + side * (stair.halfWidth - 0.02);
    const sill = stair.height(z) + 2.35;
    const tall = 1.7 + random() * 0.75;
    for (let index = 0; index < 14; index++) {
      const up = ((index + 0.5) / 14) * tall;
      const narrow =
        up > tall - 0.4 ? Math.sqrt(Math.max(0.05, 1 - ((up - tall + 0.4) / 0.4) ** 2)) : 1;
      speck(
        [x + side * 0.04, sill + up, z + spread(0.08 * narrow)],
        [0.03, 0.16, 0.24 * narrow],
        scale(MOONGLOW, 0.65),
        0.58,
      );
    }
    paintedTube(sculpt, {
      from: [x, sill, z],
      to: [x, sill + tall, z],
      radii: [0.028, 0.022],
      colour: DARK_STEEL,
      columns: 1,
    });
    paintedTube(sculpt, {
      from: [x, sill, z - 0.3],
      to: [x, sill, z + 0.3],
      radii: [0.05, 0.05],
      colour: DARK_STEEL,
      columns: 1,
    });
    for (let index = 0; index < 10; index++) {
      speck(
        [x - side * random() * 1.8, sill - random() * 1.4 + tall / 2, z + spread(0.45)],
        0.012,
        scale(MOONGLOW, 0.85),
        0.72,
        {
          motion: MOTION.drift,
          phase: random(),
        },
      );
    }
    godRay(sculpt, {
      from: [x, sill + tall * 0.65, z],
      to: [x - side * stair.halfWidth * 1.35, stair.height(z) + 0.2, z + 1.2],
      colour: MOONGLOW,
      width: 0.65,
      opacity: 0.048,
    });
  }
  return side;
}

function standing(sculpt: Sculptor, stair: Stair) {
  const { random } = sculpt;
  const z = -4 - random() * 10;
  const side = random() < 0.5 ? -1 : 1;
  armour(sculpt, [stair.middle(z) + side * (stair.halfWidth - 0.45), stair.height(z), z]);
}

function castle(random: () => number, splats: Splat[]) {
  const stair = stairOf(random);
  const stone = STONES[Math.floor(random() * STONES.length)] ?? STONES[0];
  const house = HOUSES[Math.floor(random() * HOUSES.length)] ?? HOUSES[0];
  const masonry = sculptor(random, splats, 260);
  const people = sculptor(random, splats, 900);
  steps(masonry, stair, stone, random() < 0.65 ? [scale(house[0], 0.8), house[1]] : undefined);
  walls(masonry, stair, stone);
  banners(masonry, stair, house);
  const windowSide = windows(masonry, stair);
  if (random() < 0.6) standing(masonry, stair);
  const scene = sconces(masonry, stair, 0);
  if (random() < 0.45) {
    const stormZ = -8 - random() * 10;
    scene.push({
      at: [
        stair.middle(stormZ) + windowSide * (stair.halfWidth - 0.3),
        stair.height(stormZ) + 3.2,
        stormZ,
      ],
      colour: [0.65, 0.85, 1.5],
      reach: 24,
      period: 12,
      scouts: [],
      lightning: true,
    });
  }
  const scouts = scouting(() => {
    const z = -8 - random() * 16;
    return [
      stair.middle(z) + (random() - 0.5) * stair.halfWidth,
      stair.height(z) + 1.4 + random() * 2,
      z,
    ];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    return [
      stair.middle(at) + (random() - 0.5) * Math.max(0.6, (stair.halfWidth - 0.8) * 2),
      stair.height(at),
      at,
    ];
  };
  strays(people, () => spot(-10 - random() * 5));
  const places = [spot(2.2), spot(-0.6), spot(-3.4), spot(-6.2)] as const;
  const lights = party(people, places, { scouts, first: scene.length });
  return {
    lights: [...scene, ...lights],
    partyAt: partyTorsoCentres(places),
    ambient: [0.008, 0.008, 0.014] as Vec3,
  };
}

export default castle satisfies SceneRecipe;
