/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { cylinder, plane } from "../diorama/solids";
import { distantSilhouette, flushingFlock, shootingStar } from "../diorama/beats";
import type { Diorama, Mood } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { landmark } from "../diorama/landmarks";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { lumpy } from "../diorama/props";
import { rock } from "../diorama/rocks";
import strays from "../diorama/strays";
import { birch, deadTree, oak, pine } from "../diorama/trees";
import { fern, flower, meadow, mushroom, tuft } from "../diorama/undergrowth";
import { awayFromLight, HOURS, outdoors, sky } from "../diorama/sky";
import type { Hour } from "../diorama/sky";
import { airTones, dust, dustColour, glimmers, mistBanks } from "../diorama/air";
import { applyWeather, fallingLeaves, pickWeather } from "../diorama/weather";

/*
 * A forest: the party following a winding trail beside a wandering woodland
 * stream between broad oaks, tiered pines and pale birches, by day, at dusk
 * or by night, in summer green or autumn gold, with ferns, wildflowers,
 * mushrooms and mossy logs underfoot, shafts of light slanting through the
 * leaves, and pulsing fireflies after dark.
 */

const FAR = -55;

const SEASONS = [
  {
    grass: ["#466830", "#3a5a2a", "#5c7036", "#324e28"],
    leaves: ["#386e30", "#2c5c2e", "#4e7c36"],
    pines: "#1c4832",
  },
  {
    grass: ["#7c7634", "#6a602c", "#8c7e3a", "#56542a"],
    leaves: ["#b45828", "#c88636", "#983c28"],
    pines: "#224632",
  },
];

function woodlandStream(
  d: Diorama,
  {
    brook,
    brookWidth,
    height,
    hour,
    knoll,
    moss,
  }: {
    brook: (z: number) => number;
    brookWidth: (z: number) => number;
    height: (x: number, z: number) => number;
    hour: Hour;
    knoll: number;
    moss: Vec3;
  },
) {
  const waterByHour = {
    dawn: { deep: "#344e6a", glint: "#f0c0a8", foam: "#f6dcc8" },
    day: { deep: "#245268", glint: "#96c8d8", foam: "#dceee8" },
    dusk: { deep: "#38425e", glint: "#d89068", foam: "#e6c4a8" },
    night: { deep: "#0e2038", glint: "#4a78a8", foam: "#8ab0cc" },
  };
  const waterDeep = linear(waterByHour[hour].deep);
  const waterGlint = linear(waterByHour[hour].glint);
  const waterFoam = linear(waterByHour[hour].foam);
  const stream = d.flowingPiece([0, 0, 0], {
    speed: 1.05,
    scale: 0.95,
    shimmer: 0.36,
    glint: waterGlint,
    emissive: 0.05,
    waveAmp: 0.022,
    chop: 0.72,
    foam: 0.1,
  });
  const streamDepth = 58;
  const waterRibbon = plane({
    width: 1,
    height: streamDepth,
    widthSegments: 12,
    heightSegments: 96,
  });
  waterRibbon.rotateX(-Math.PI / 2);
  waterRibbon.translate(0, 0, -streamDepth / 2 + 4);
  waterRibbon
    .moved(([x, , z]) => {
      const half = brookWidth(z) * 1.15;
      const cx = brook(z) + x * half * 2;
      const bed = height(brook(z), z);
      return [cx, bed + 0.3 + Math.sin(z * 2.3) * Math.abs(x) * 0.05, z];
    })
    .computeNormals();
  stream.glow(waterRibbon, (at) => {
    const ripple = fbm(at[0] * 1.5, at[2] * 0.6, knoll + 5);
    const half = brookWidth(at[2]);
    const bank = Math.min(1, Math.abs(at[0] - brook(at[2])) / Math.max(0.5, half));
    const foam = Math.max(0, bank - 0.8) * 2 * (0.45 + ripple * 0.85);
    const body = blend(waterDeep, waterGlint, Math.max(0, ripple - 0.32) * 1.1 + bank * 0.1);
    return blend(body, waterFoam, Math.min(0.5, foam));
  });
  // Naturalistic rocky shorelines: mossy boulders, river cobble clusters, and waterside reeds along both banks.
  const cobble = linear("#6c6864");
  const wetStone = linear("#48484c");
  for (let z = 2; z > -32; z -= d.between(1.2, 2.4)) {
    const half = brookWidth(z);
    for (const side of [-1, 1] as const) {
      if (d.random() < 0.25) continue;
      const bx = brook(z) + side * (half * d.between(0.82, 1.18));
      const by = height(bx, z);
      const roll = d.random();
      if (roll < 0.45) {
        rock(d.piece([bx, by - 0.06, z]), {
          size: d.between(0.22, 0.52),
          colour: d.random() < 0.5 ? cobble : wetStone,
          top: moss,
          tall: d.between(0.38, 0.72),
        });
      } else if (roll < 0.78) {
        // Cluster of smooth river cobbles hugging the waterline.
        const cluster = d.piece([bx, by - 0.02, z]);
        for (let stone = 0; stone < 3 + d.roll(3); stone++) {
          const r = d.between(0.08, 0.2);
          cluster.solid(
            lumpy(icosahedron({ radius: r, detail: 1 }), 0.22, { seed: d.roll(999), scale: 5 }),
            shade(d.random() < 0.5 ? cobble : wetStone, d.between(-0.25, 0.2)),
            {
              at: [d.between(-0.35, 0.35), r * 0.3, d.between(-0.4, 0.4)],
              size: [1.3, 0.48, 1.1],
              finish: "stone",
            },
          );
        }
      } else {
        // Waterside reeds & bank fern overhanging the shoreline.
        const bankPiece = d.piece([bx, by - 0.02, z]);
        tuft(bankPiece, [0, 0, 0], { colour: shade(moss, -0.15), size: d.between(1.3, 2) });
        if (d.random() < 0.55) fern(bankPiece, [side * 0.22, 0.02, 0], { colour: moss, size: 0.9 });
      }
    }
  }
}

function mossyLog(piece: Piece) {
  const d = piece.diorama;
  const length = d.between(2, 3.4);
  piece.body.rotation.y = d.between(0, Math.PI);
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.26,
        radiusBottom: 0.34,
        height: length,
        radialSegments: 10,
        heightSegments: 6,
      }),
      0.14,
      { seed: d.roll(999), scale: 3.5 },
    ),
    linear("#5a4030"),
    { at: [0, 0.24, 0], turn: [0, 0, Math.PI / 2], finish: "bark" },
  );
  for (let cushion = 0; cushion < 4; cushion++) {
    const along = d.between(-length * 0.35, length * 0.35);
    piece.solid(
      lumpy(icosahedron({ radius: d.between(0.2, 0.34), detail: 2 }), 0.24, {
        seed: d.roll(999),
        scale: 5,
      }),
      shade(linear("#304c24"), d.between(-0.18, 0.16)),
      { at: [along, 0.46, d.between(-0.1, 0.1)], size: [1.5, 0.42, 0.9], finish: "foliage" },
    );
  }
}

function fireflies(
  d: Diorama,
  { trail, height }: { trail: (z: number) => number; height: (x: number, z: number) => number },
) {
  const fireflyColour = linear("#d8ff6a");
  for (let index = 0; index < 16; index++) {
    const z = d.between(-20, 1);
    const x = trail(z) + d.between(-5.5, 5.5);
    const piece = d.piece([x, height(x, z) + d.between(0.45, 2.2), z]);
    const fly = piece.part();
    fly.glow(icosahedron({ radius: 0.015, detail: 0 }), [2.2, 2.6, 0.9]);
    // Keep real point lights on 5 hero fireflies so fragment lighting stays fast while all 16 pulse and glow.
    const glowLight =
      index < 5
        ? d.pointLight([0, 0, 0], fireflyColour, {
            strength: 1.8,
            reach: 4.2,
            kind: "steady",
            piece: fly.hinge,
          })
        : undefined;
    if (!glowLight) {
      fly.sheen(icosahedron({ radius: 0.055, detail: 0 }), [0.7, 0.9, 0.25]);
    }
    const baseStrength = glowLight?.intensity ?? 0;
    const glint = d.between(0, 20);
    const pace = d.between(0.85, 1.45);
    d.onPose((seconds) => {
      const t = seconds * 0.4 + glint;
      fly.hinge.position.set(
        Math.sin(t) * 0.55,
        Math.sin(t * 1.7) * 0.28,
        Math.cos(t * 0.8) * 0.45,
      );
      const pulse = Math.max(0, Math.sin(seconds * pace + glint * 3)) ** 2.2;
      if (glowLight) glowLight.intensity = baseStrength * pulse;
      const size = 0.25 + pulse * 0.95;
      fly.body.scale.set(size, size, size);
    });
  }
}

/** Mossy standing waystone and weathered gothic ruin pillar framing opposing thirds of the glade. */
function gladeRuins(
  d: Diorama,
  {
    trail,
    height,
    hour,
  }: { trail: (z: number) => number; height: (x: number, z: number) => number; hour: Hour },
) {
  const stoneSide: -1 | 1 = d.random() < 0.5 ? -1 : 1;
  const stoneZ = d.between(-17, -12);
  const stoneX = trail(stoneZ) + stoneSide * d.between(3.4, 5.2);
  const waystone = d.piece([stoneX, height(stoneX, stoneZ), stoneZ]);
  waystone.body.rotation.y = -stoneSide * 0.45;
  placePart(waystone, landmarks, "forestWaystone");
  d.pointLight([0, 2.2, 0], linear("#6ee8d8"), {
    strength: hour === "night" ? 5.2 : 2.2,
    reach: 9,
    period: 5.2,
    piece: waystone,
  });
  const ruinZ = d.between(-24, -18);
  const ruinX = trail(ruinZ) - stoneSide * d.between(4.2, 6.2);
  d.feature = [stoneX, height(stoneX, stoneZ) + 2.2, stoneZ];
  if (d.random() < 0.5) {
    // A broken colonnade beside the trail, the trees grown up through it.
    const z = d.between(-18, -14);
    const x = trail(z) - stoneSide * d.between(2.5, 4);
    landmark(d, "ancientRuins", {
      at: [x, height(x, z) - 0.2, z],
      tall: d.between(5, 6.5),
      turn: d.between(-0.3, 0.3),
    });
  } else {
    const ruin = d.piece([ruinX, height(ruinX, ruinZ), ruinZ]);
    ruin.body.rotation.y = stoneSide * 0.6;
    placePart(ruin, landmarks, "ruinedPillar");
  }
}

/** Mist lying among the trees, thicker where they close in, and the light catching whatever's in the air. */
function woodlandAir(
  d: Diorama,
  { mood, ground: floor, dusty }: { mood: Mood; ground: (z: number) => number; dusty: boolean },
) {
  mistBanks(d, {
    tones: airTones(mood),
    ground: (z) => floor(z) - 0.3,
    tall: 2.4,
    near: -9,
    far: -44,
    count: 3,
    thick: 0.55,
  });
  if (dusty)
    dust(d, {
      from: [-9, 0, -20],
      to: [9, 6.5, 7],
      colour: dustColour(mood, 2.2),
      count: 620,
      radius: 0.018,
    });
}

export default function forest(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const weather = pickWeather(d);
  const season = d.pick(SEASONS);
  const { spec, mood } = outdoors(d, hour, { weather });
  d.light(
    hour === "day" && weather === "clear"
      ? { ...mood, haze: { ...mood.haze, colour: linear("#9cc0b4") } }
      : mood,
  );
  sky(d, spec);
  // The trail bends away from the sun or moon, leaving its light a gap to stream through.
  const bend = d.between(2, 4) * awayFromLight(spec);
  const phase = d.between(0, 6);
  const trail = (z: number) => Math.sin(z * 0.07 + phase) * bend - Math.sin(phase) * bend;
  const brookSide = d.random() < 0.5 ? -1 : 1;
  const knoll = d.roll(9999);
  const brook = (z: number) =>
    trail(z) +
    brookSide * (3.8 + Math.sin(z * 0.14 + phase * 1.3) * 1.4) +
    (fbm(z * 0.09, 1.7, knoll + 7) - 0.5) * 1.8;
  const brookWidth = (z: number) => 0.95 + fbm(z * 0.15, 4.3, knoll + 9) * 0.85;
  const height = (x: number, z: number) => {
    const off = Math.abs(x - trail(z));
    const toBrook = Math.abs(x - brook(z));
    const half = brookWidth(z);
    const away = Math.min(1, Math.max(0, (off - 1.2) / 5.5));
    const bankNoise = (fbm(x * 0.55, z * 0.55, knoll + 11) - 0.5) * 0.45;
    const channel = Math.max(0, 1 - (toBrook + bankNoise) / (half + 1.15)) ** 1.45 * 0.72;
    return (
      relief([x, z], knoll, 0.72 + away * 1.35) + Math.max(0, off - 2.6) ** 1.3 * 0.1 - channel
    );
  };
  const grass = season.grass.map((hex) => linear(hex));
  const dirt = [linear("#7c6040"), linear("#684e34")];
  const pebbleBank = linear("#5c564a");
  const wetBank = linear("#3e3c32");
  const night = hour === "night" ? -0.6 : 0;
  ground(d, {
    height,
    far: FAR - 10,
    colour: (at) => {
      const off = Math.abs(at[0] - trail(at[2]));
      const toBrook = Math.abs(at[0] - brook(at[2]));
      const half = brookWidth(at[2]);
      const patch = fbm(at[0] * 0.18, at[2] * 0.18, knoll + 1);
      if (toBrook < half + 0.15 + patch * 0.3)
        return shade(blend(wetBank, pebbleBank, patch * 0.65), night - 0.2);
      if (toBrook < half + 0.95 + patch * 0.55) {
        const t = Math.min(1, Math.max(0, (toBrook - half - 0.15) / 0.85));
        const mossyDirt = blend(dirt[1]!, grass[1]!, 0.45);
        return shade(blend(pebbleBank, mossyDirt, t * (0.6 + patch * 0.4)), night - 0.08);
      }
      if (off < 1.1 + patch * 0.8) return shade(dirt[patch > 0.5 ? 0 : 1] ?? dirt[0]!, night);
      return shade(
        grass[Math.min(grass.length - 1, Math.floor(patch * grass.length * 1.2))] ?? grass[0]!,
        night,
      );
    },
  });
  woodlandStream(d, { brook, brookWidth, height, hour, knoll, moss: shade(grass[0]!, night) });
  const leaves = season.leaves.map((hex) => linear(hex));
  const pines = linear(season.pines);
  const ground_ = (x: number, z: number): Vec3 => [x, height(x, z) - 0.05, z];
  for (let z = 1; z > FAR; z -= d.between(1.6, 3)) {
    for (const side of [-1, 1]) {
      const near = z > -4;
      const x = trail(z) + side * (near ? d.between(6.5, 9) : d.between(3.5, 16));
      if (Math.abs(x - brook(z)) < 1.8) continue;
      const animated = z > -22;
      const piece = animated ? d.piece(ground_(x, z)).moving() : d.piece(ground_(x, z));
      const kind = d.random();
      const detail = z > -20 ? 1 : 0;
      const size = near ? d.between(1.2, 1.5) : d.between(0.8, 1.3);
      if (kind < 0.4) oak(piece, { height: 7 * size, leaves: d.pick(leaves), detail });
      else if (kind < 0.72) pine(piece, { height: 8 * size, leaves: pines, detail });
      else if (kind < 0.92)
        birch(piece, { height: 7 * size, leaves: shade(d.pick(leaves), 0.4), detail });
      else deadTree(piece, { height: 5 * size, detail });
      const sway = d.between(0, 6);
      if (animated) {
        d.onPose((seconds) => {
          piece.body.rotation.z = Math.sin(seconds * 0.8 + sway) * 0.012;
        });
      }
    }
  }
  for (let x = -60; x < 60; x += d.between(3, 6)) {
    const piece = d.piece(ground_(x, FAR - d.between(0, 6)));
    pine(piece, { height: d.between(9, 14), leaves: pines, detail: 0 });
  }
  const blades = grass.map((tone) => shade(tone, -0.1 + night));
  for (let z = 2; z > -26; z -= 4) {
    for (let x = -14; x <= 14; x += 4) {
      meadow(d, [trail(z) + x + d.between(-1, 1), 0, z + d.between(-1, 1)], {
        spread: 4.5,
        count: z > -10 ? 70 : 40,
        colours: blades,
        height,
        keep: (gx, gz) =>
          Math.abs(gx - trail(gz)) > 1.3 + fbm(gx * 0.18, gz * 0.18, knoll + 1) * 0.8 &&
          Math.abs(gx - brook(gz)) > 1.35,
      });
    }
  }
  const blooms =
    season === SEASONS[0]
      ? ["#d8be5c", "#a87cc0", "#c86250", "#e4dec8"].map((hex) => linear(hex))
      : ["#d47a2c", "#b84026", "#d8aa44", "#943426"].map((hex) => linear(hex));
  for (let index = 0; index < 34; index++) {
    const z = d.between(FAR * 0.6, 3);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = trail(z) + side * d.between(1.5, 6.2);
    const piece = d.piece(ground_(x, z));
    const roll = d.random();
    if (roll < 0.32)
      fern(piece, [0, 0, 0], { colour: shade(d.pick(grass), -0.2), size: d.between(0.8, 1.4) });
    else if (roll < 0.54) {
      for (let blade = 0; blade < 4; blade++)
        tuft(piece, [d.between(-0.5, 0.5), 0, d.between(-0.4, 0.4)], {
          colour: d.pick(grass),
          size: 1.4,
        });
      for (let bloom = 0; bloom < 7; bloom++) {
        flower(piece, [d.between(-0.55, 0.55), 0, d.between(-0.45, 0.45)], {
          petal: shade(d.pick(blooms), night * 0.6),
          stalk: shade(grass[0]!, -0.4),
        });
      }
    } else if (roll < 0.72)
      rock(piece, {
        size: d.between(0.3, 0.75),
        colour: linear("#6e6a72"),
        top: linear("#3a582c"),
      });
    else if (roll < 0.88) mossyLog(piece);
    else {
      for (let cap = 0; cap < 4; cap++) {
        mushroom(piece, [d.between(-0.3, 0.3), 0, d.between(-0.3, 0.3)], {
          cap: hour === "night" ? linear("#6ae0c8") : linear("#c8382a"),
          size: d.between(0.8, 1.6),
          glows: hour === "night",
        });
      }
    }
  }
  woodlandAir(d, {
    mood,
    ground: (z) => height(trail(z), z),
    dusty: hour !== "night" && weather !== "rain" && weather !== "storm",
  });
  applyWeather(d, weather, { mood, ground: (z) => height(trail(z), z) });
  if (season === SEASONS[1]) fallingLeaves(d, { colours: leaves, height });
  if (hour === "night" && weather !== "storm") {
    fireflies(d, { trail, height });
    glimmers(d, {
      from: [-10, 0.1, -26],
      to: [10, 3.6, 5],
      colours: [
        [1.6, 2.1, 0.5],
        [2.1, 1.8, 0.4],
      ],
    });
  }
  if (hour === "night" && weather === "clear") shootingStar(d);
  if (d.random() < 0.7) {
    const z = d.between(-18, -10);
    const side = d.random() < 0.5 ? -1 : 1;
    flushingFlock(d, { at: [trail(z) + side * 4.5, height(trail(z), z) + 4.2, z], kind: "birds" });
  } else {
    distantSilhouette(d, { from: [-18, 12, -24], to: [18, 14, -22], kind: "wing" });
  }
  gladeRuins(d, { trail, height, hour });

  const spot = (z: number, across = d.between(-1.1, 1.1)): Vec3 => {
    const at = z + d.between(-0.6, 0.6);
    return ground_(trail(at) + across, at);
  };
  strays(d, () => spot(-10 - d.random() * 6), { soil: true });
  d.aside = [0.5, 1.8];
  d.above = [0.8, 1.6];
  d.third = 0.34;
  d.pullback = [5.2, 7.8];
  d.beams.strength = 1.5;
  party(d, [spot(-0.6, -1), spot(-2.4, 1), spot(-4.8, -0.6), spot(-7.2, 0.8)], {
    daylight: hour === "day",
    seed,
    formations: ["column", "camp", "huddle"],
    scouts: Array.from({ length: 12 }, () => {
      const z = d.between(-28, -9);
      return [trail(z) + d.between(-3, 3), d.between(1.2, 3.6), z] as Vec3;
    }),
  });
}
