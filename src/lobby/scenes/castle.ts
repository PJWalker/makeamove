/* eslint-disable @typescript-eslint/no-magic-numbers */
import { flame, TORCHLIGHT } from "../fire";
import { godRay, partyTorsoCentres } from "../godRays";
import { party } from "../party";
import { DARK_STEEL, GOLD, palette, sculptor, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { scouting } from "../sceneRecipe";
import { armour, strays } from "../strays";
import type { Light, SceneRecipe } from "../sceneRecipe";
import { add, hex, MOTION, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";

/*
 * Inside a castle: the party on a stone stair between walls of dressed
 * stone, lit by torches in sconces, under banners and past windows full of
 * moonlight. Each castle has its own stair, broad or narrow, going up or
 * down, straight or winding round, with steps big or small, and its own
 * landings, stone, house colours, and perhaps a carpet down the middle.
 */

const NEAR = 8;
const FAR = -36;
/** Where the first step is. */
const FOOT = 3;

const STONES = [
  palette(["#6a6460", "#5a5450", "#76706a", "#4e4a48"]),
  palette(["#6e6050", "#5e5244", "#7a6a58", "#52483e"]),
  palette(["#5a5e64", "#4c5056", "#686c70", "#42464c"]),
] as const;
const MORTAR = hex("#2a2624");
const HOUSES = [
  [hex("#7a1a1e"), GOLD],
  [hex("#1e2e6a"), hex("#c8c0a8")],
  [hex("#1e4a2a"), GOLD],
  [hex("#4a1e5a"), hex("#c8c0a8")],
  [hex("#1a1a1e"), hex("#a01a1a")],
] as const;
const MOONGLOW: Vec3 = [0.35, 0.45, 0.75];

/** This castle's stair: up or down, straight or turning, broad or narrow, with steps big or small. */
function stairOf(random: () => number) {
  const tread = 0.3 + random() * 0.3;
  const rise = tread * (0.28 + random() * 0.24);
  const way = random() < 0.7 ? 1 : -1;
  // Turning one way or the other, as a stair winding round a tower does, or straight.
  const bend = random() < 0.5 ? 0 : (random() < 0.5 ? -1 : 1) * (0.005 + random() * 0.008);
  const landings = Array.from({ length: 1 + Math.floor(random() * 2) }, (_, index) => ({
    from: -4 - index * 11 - random() * 5,
    long: 1.4 + random() * 1.6,
  }));
  /** How far up the stair a depth is, along the slope, not counting the landings. */
  const climbed = (z: number) => {
    let run = Math.max(0, FOOT - z);
    for (const { from, long } of landings) run -= Math.min(long, Math.max(0, from - z));
    return run;
  };
  return {
    rise,
    tread,
    halfWidth: 1.5 + random() ** 0.8 * 2.5,
    /** 1 going up, -1 going down. */
    way,
    /** Where the middle of the stair is across, at a depth. */
    middle: (z: number) => bend * Math.max(0, FOOT - 1 - z) ** 2,
    wall: 6 + random() * 2,
    /** The height of the step under a depth. */
    height: (z: number) => way * Math.floor(climbed(z) / tread) * rise,
    /** Whether a depth is the front edge of a step. */
    nosing: (z: number) => climbed(z) % tread < 0.05 && climbed(z) > 0,
    climbed,
  };
}
type Stair = ReturnType<typeof stairOf>;

const depthOf = (z: number) => (NEAR - z) / (NEAR - FAR);

/** The treads and risers, and a carpet up the middle if the castle has one. */
function steps(
  { random, spread, pick, shade, patch }: Sculptor,
  stair: Stair,
  stone: (typeof STONES)[number],
  carpet?: readonly [Vec3, Vec3],
) {
  const carpetHalf = 0.5 + random() * 0.4;
  for (let index = 0; index < 64_000; index++) {
    const z = FAR + (NEAR - FAR) * random();
    const depth = depthOf(z);
    if (random() > 1 - depth * 0.8) continue;
    const x = spread(stair.halfWidth);
    const onCarpet = carpet !== undefined && Math.abs(x) < carpetHalf;
    const edging = onCarpet && Math.abs(x) > carpetHalf - 0.07;
    const across = stair.middle(z) + x;
    const size = (0.03 + random() * 0.03) * (0.5 + depth * 1.6);
    const riser = random() < stair.rise / (stair.rise + stair.tread);
    const y = stair.height(z);
    const at: Vec3 = riser
      ? [across, y - stair.way * random() * stair.rise, z + (stair.climbed(z) % stair.tread)]
      : [across, y + spread(0.01), z];
    const paint = onCarpet ? carpet[edging ? 1 : 0] : pick(stone);
    // Risers face away from the light above, and each tread is shadowed where it meets the next riser.
    const shadowed = riser || stair.climbed(z) % stair.tread > stair.tread - 0.06 ? 0.5 : 1;
    const worn = (onCarpet ? 1 : 1 + 0.2 * Math.exp(-x * x)) * shadowed;
    patch(
      at,
      riser ? [0, 0, stair.way] : [spread(0.1), 1, spread(0.1)],
      [1, 0, 0],
      [size * (1.4 + random()), size * (0.4 + random() * 0.2)],
      scale(shade(paint, onCarpet ? 0.08 : 0.12), worn),
      0.65 + random() * 0.3,
      random(),
    );
  }
}

/** The stairwell's walls, of stone blocks laid in courses, and the vault over them. */
function walls(
  { random, spread, shade, patch }: Sculptor,
  stair: Stair,
  stone: (typeof STONES)[number],
) {
  const block = { high: 0.36 + random() * 0.14, long: 0.6 + random() * 0.35 };
  for (let index = 0; index < 84_000; index++) {
    const z = FAR + (NEAR - FAR) * random();
    const depth = depthOf(z);
    if (random() > 1 - depth * 0.78) continue;
    const side = random() < 0.5 ? -1 : 1;
    const base = stair.height(z) - 0.4;
    const up = random() * (stair.wall + 2.4);
    // Up the wall, then round the vault from one side to the middle.
    const vault = Math.max(0, up - stair.wall) / 2.4;
    const angle = (vault * Math.PI) / 2;
    const x = stair.middle(z) + side * stair.halfWidth * Math.cos(angle);
    const y = base + Math.min(up, stair.wall) + Math.sin(angle) * stair.halfWidth * 0.7;
    const course = Math.floor(y / block.high);
    const along = z / block.long + (course % 2) * 0.5;
    const inBlock = Math.min(
      y / block.high - course,
      1 - (y / block.high - course),
      (along - Math.floor(along)) * 2,
      (1 - along + Math.floor(along)) * 2,
    );
    const mortar = inBlock < 0.11;
    const hash =
      Math.abs(Math.sin(course * 12.9898 + Math.floor(along) * 78.233) * 43_758.5453) % 1;
    const paint = mortar ? MORTAR : (stone[Math.floor(hash * stone.length)] ?? stone[0]);
    const facing: Vec3 = vault > 0 ? [-Math.cos(angle) * side, -Math.sin(angle), 0] : [-side, 0, 0];
    const size = (0.03 + random() * 0.03) * (0.5 + depth * 1.6);
    const roof = 1 - 0.6 * Math.min(1, (y - base) / (stair.wall + 1.5));
    patch(
      add([x, y, z], scale(facing, mortar ? -0.02 : Math.min(0.03, inBlock * 0.1))),
      facing,
      [0, spread(0.1), 1],
      [size * (1.4 + random()), size * (0.7 + random() * 0.3)],
      scale(shade(paint, 0.1), roof * 0.8),
      0.6 + random() * 0.35,
      random(),
    );
  }
}

/** Torches in iron sconces up the walls, each a light. */
function sconces(sculpt: Sculptor, stair: Stair, first: number): Light[] {
  const { random, tube, ellipsoid } = sculpt;
  const lights: Light[] = [];
  let side = random() < 0.5 ? -1 : 1;
  for (let z = -2 - random() * 3; lights.length < 3 && z > -26; z -= 5 + random() * 4) {
    const at: Vec3 = [
      stair.middle(z) + side * (stair.halfWidth - 0.18),
      stair.height(z) + 2 + random() * 0.4,
      z,
    ];
    tube(add(at, [side * 0.18, -0.3, 0]), add(at, [0, -0.06, 0]), [0.025, 0.02], DARK_STEEL);
    ellipsoid(at, [0.07, 0.05, 0.07], DARK_STEEL);
    tube(add(at, [0, -0.2, 0]), add(at, [0, 0.12, 0]), [0.03, 0.035], WOOD);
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

/** Banners in the house's colours, hanging from rods high on the walls. */
function banners(
  { random, ellipsoid, tube }: Sculptor,
  stair: Stair,
  [field, charge]: readonly [Vec3, Vec3],
) {
  for (let z = -1 - random() * 4; z > -30; z -= 3.5 + random() * 4) {
    if (random() < 0.3) continue;
    const side = random() < 0.5 ? -1 : 1;
    const x = stair.middle(z) + side * (stair.halfWidth - 0.08);
    const top = stair.height(z) + stair.wall - 0.6 - random();
    const long = 1.8 + random() * 1.4;
    tube([x, top, z - 0.5], [x, top, z + 0.5], [0.025, 0.025], GOLD);
    ellipsoid([x, top - long / 2, z], [0.02, long / 2, 0.42], field, { vary: 0.1, folds: 0 });
    ellipsoid([x - side * 0.02, top - long * 0.45, z], [0.012, long * 0.18, 0.1], charge, {
      vary: 0.1,
    });
    ellipsoid([x - side * 0.02, top - long * 0.45, z], [0.012, 0.1, long * 0.14], charge, {
      vary: 0.1,
    });
  }
}

/** Tall windows on one wall, moonlight showing through them, and dust drifting in it. */
function windows(sculpt: Sculptor, stair: Stair) {
  const { random, spread, speck } = sculpt;
  const side = random() < 0.5 ? -1 : 1;
  for (let z = -3 - random() * 4; z > -30; z -= 6 + random() * 5) {
    const x = stair.middle(z) + side * (stair.halfWidth + 0.02);
    const sill = stair.height(z) + 2.4;
    const tall = 1.6 + random() * 0.8;
    for (let index = 0; index < 60; index++) {
      const up = random() * tall;
      const narrow = up > tall - 0.3 ? Math.sqrt(1 - ((up - tall + 0.3) / 0.3) ** 2) : 1;
      speck(
        [x, sill + up, z + spread(0.26 * narrow)],
        [0.02, 0.07, 0.06],
        scale(MOONGLOW, 0.5),
        0.5,
      );
    }
    for (let index = 0; index < 18; index++) {
      speck(
        [x - side * random() * 1.8, sill - random() * 1.5 + tall / 2, z + spread(0.5)],
        0.01,
        scale(MOONGLOW, 0.8),
        0.7,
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
      opacity: 0.045,
    });
  }
  return side;
}

/** A suit of armour standing on a landing. */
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
  // Distant thunderstorm outside the arrow-slits on nearly half of castles.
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
  // Up the stair ahead.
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
      stair.middle(at) + (random() * 2 - 1) * Math.max(0.3, stair.halfWidth - 0.8),
      stair.height(at),
      at,
    ];
  };
  strays(people, () => spot(-10 - random() * 5));
  const places = [spot(2.2), spot(-0.6), spot(-3.4), spot(-6.2)] as const;
  const lights = party(people, places, {
    scouts,
    first: scene.length,
  });
  return {
    lights: [...scene, ...lights],
    partyAt: partyTorsoCentres(places),
    ambient: [0.008, 0.008, 0.014] as Vec3,
  };
}

export default castle satisfies SceneRecipe;
