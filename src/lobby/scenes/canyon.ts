/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cylinder, plane } from "../diorama/solids";
import { distantSilhouette, fallingDebris, shootingStar } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Paint, Piece, Vec3 } from "../diorama/kit";
import { landmark } from "../diorama/landmarks";
import { leafage } from "../diorama/leaves";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { swept } from "../diorama/sweep";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { rock } from "../diorama/rocks";
import strays from "../diorama/strays";
import { awayFromLight, HOURS, outdoors, sky } from "../diorama/sky";
import { airTones, dust, dustColour, mistBanks } from "../diorama/air";
import { scale } from "../diorama/vec";
import { applyWeather, pickWeather } from "../diorama/weather";
import { strata } from "./common";

/*
 * A sun-baked sandstone canyon: layered terracotta cliffs and flat-topped
 * mesas, a natural rock arch spanning the sky, a dry sandy wash or shimmering
 * desert oasis pool, scrub tufts, drifting golden dust motes, and stark warm
 * light — a sharp contrast to the cool forests and dark underground tunnels.
 */

const FAR = -52;
const SANDSTONE = ["#b85e38", "#9e482c", "#d0824a", "#7c3824"];

/** A towering terraced sandstone butte or mesa with stepped strata ledges and a talus apron blending into the sand. */
function mesa(
  d: Diorama,
  at: Vec3,
  { radius, tall, paint }: { radius: number; tall: number; paint: Paint },
) {
  const piece = d.piece(at);
  const seed = d.roll(999);
  const fullH = tall + 5;
  const body = cylinder({
    radiusTop: 1,
    radiusBottom: 1,
    height: 1,
    radialSegments: 56,
    heightSegments: 48,
  })
    .moved(([x, y, z]) => {
      const up = y + 0.5;
      const lump = fbm(x * 1.1, z * 1.1 + up * 0.5, seed) - 0.5;
      // Rain has fluted the walls from top to bottom, and worn the soft beds back from the hard ones.
      const flute = 1 - Math.abs(fbm(x * 3.4, z * 3.4 + up * 0.35, seed + 1) * 2 - 1);
      const bed = fbm(up * fullH * 0.42, 3.7, seed + 2);
      const ledge = Math.min(1, Math.max(0, (bed - 0.42) * 7));
      const wide =
        radius *
        (1.32 - up * 0.5 + (1 - up) ** 3 * 0.35 + lump * 0.7 - flute * 0.16 + ledge * 0.11);
      return [x * wide, y * fullH, z * wide];
    })
    .computeNormals();
  piece.solid(body, paint, { at: [0, fullH / 2 - 4.8, 0], finish: "shale" });
  // Sloped sandstone scree / talus boulders around the base so the cliff merges naturally into the sand.
  for (let index = 0; index < 4; index++) {
    const angle = (index / 4) * Math.PI * 2 + d.between(-0.4, 0.4);
    const out = radius * d.between(1.05, 1.38);
    rock(piece, {
      at: [Math.cos(angle) * out, -0.45, Math.sin(angle) * out],
      size: radius * d.between(0.22, 0.36),
      tall: d.between(0.32, 0.52),
      colour: linear(SANDSTONE[2]!),
      top: linear("#c88a54"),
      finish: "stone",
    });
  }
}

/** A natural arch of sandstone spanning high across the canyon: its beds worn back between ledges, its feet broad in the walls. */
function stoneArch(d: Diorama, z: number, { span, height }: { span: number; height: number }) {
  const piece = d.piece([0, -0.4, z]);
  piece.body.rotation.y = d.between(-0.14, 0.14);
  const seed = d.roll(9999);
  const steps = 84;
  const path = Array.from({ length: steps }, (_, index) => {
    const along = index / (steps - 1);
    const angle = -0.22 + along * (Math.PI + 0.44);
    const crown = Math.max(0, Math.sin(along * Math.PI));
    return {
      at: [
        Math.cos(angle) * span,
        Math.sin(angle) * height + (fbm(along * 6, 3, seed) - 0.5) * 1.6,
        Math.sin(along * Math.PI * 2) * 1.1,
      ] as Vec3,
      radius: (3.1 - crown * 1.75) * (0.75 + fbm(along * 9, 7, seed) * 0.5),
    };
  });
  const arch = swept(path, { around: 30 });
  arch
    .moved(([x, y, depth]) => {
      // Beds lie level, so each ledge runs right round it; soft ones are cut back.
      const bed = fbm(y * 0.75 + 20, (x + depth) * 0.05 + 20, seed + 2);
      const ledge = Math.min(1, Math.max(0, (bed - 0.42) * 6));
      const rib = fbm(x * 0.55 + 40, y * 0.35 + depth * 0.4 + 20, seed + 3) - 0.5;
      const centre = path[Math.round(Math.min(1, Math.max(0, 0.5 - x / span / 2)) * (steps - 1))]!;
      const out = 1 + (ledge - 0.6) * 0.2 + rib * 0.42;
      return [
        x,
        centre.at[1] + (y - centre.at[1]) * (Math.abs(x) < span * 0.7 ? out : 1),
        depth * out,
      ];
    })
    .computeNormals();
  const [dark, middle, light, cap] = ["#6c2e1c", "#a85230", "#d8884e", "#e4a668"].map((hex) =>
    linear(hex),
  );
  arch.paint(([x, y, depth], index) => {
    const [, up] = arch.normalAt(index);
    const bed = fbm(y * 0.75 + 20, (x + depth) * 0.05 + 20, seed + 2);
    const fine = fbm(y * 2.6 + 9, x * 0.1 + 30, seed + 5);
    const own = blend(dark!, bed > 0.5 ? light! : middle!, Math.min(1, bed * 0.8 + fine * 0.5));
    return blend(shade(own, (fine - 0.5) * 0.6), cap!, Math.min(0.85, Math.max(0, up - 0.3) * 1.5));
  });
  piece.solid(arch, "own", { finish: "shale" });
  return [0, height * 0.72, z] as Vec3;
}

/** A low sagebrush clinging to the sand: woody stems, and small grey-green leaves the sun has bleached. */
function scrub(piece: Piece, at: Vec3) {
  const d = piece.diorama;
  const sage = linear("#6c7a48");
  for (let mound = 0; mound < 3; mound++) {
    const size = d.between(0.2, 0.36);
    piece.solid(
      leafage(d, {
        at: [at[0] + d.between(-0.3, 0.3), at[1] + size * 0.45, at[2] + d.between(-0.3, 0.3)],
        radius: [size * 1.3, size * 0.95, size * 1.2],
        sprigs: 70,
        leaf: 0.085,
        slim: 0.4,
        hang: -0.5,
        colour: shade(sage, d.between(-0.3, 0.1)),
        lit: linear("#c9c48a"),
      }),
      "own",
      { finish: "foliage" },
    );
  }
}

/** Recessed natural oasis pool nestled inside the carved basin, ringed by boulders and desert scrub. */
function oasisPool(
  d: Diorama,
  {
    poolX,
    poolZ,
    hour,
    height,
    rocks,
  }: {
    poolX: number;
    poolZ: number;
    hour: string;
    height: (x: number, z: number) => number;
    rocks: readonly Vec3[];
  },
) {
  const pool = d.flowingPiece([poolX, height(poolX, poolZ) + 0.55, poolZ], {
    speed: 0.35,
    scale: 0.9,
    shimmer: 0.58,
    glint: hour === "night" ? linear("#5c8eb8") : linear("#9ce0dc"),
    emissive: 0.06,
    waveAmp: 0.028,
    chop: 0.65,
    foam: 0.22,
  });
  const disc = plane({ width: 5.2, height: 6.8, widthSegments: 16, heightSegments: 16 });
  disc.rotateX(-Math.PI / 2);
  pool.glow(disc, (at) => {
    const r = Math.hypot(at[0] / 2.4, at[2] / 3.2);
    return blend(linear("#0c4656"), linear("#2a7e88"), Math.min(1, r * 0.85));
  });
  for (let ring = 0; ring < 9; ring++) {
    const a = (ring / 9) * Math.PI * 2 + d.between(-0.2, 0.2);
    const rx = poolX + Math.cos(a) * d.between(2.1, 2.8);
    const rz = poolZ + Math.sin(a) * d.between(2.8, 3.6);
    const edgePiece = d.piece([rx, height(rx, rz) - 0.04, rz]);
    if (ring % 2 === 0)
      rock(edgePiece, {
        size: d.between(0.32, 0.72),
        colour: d.pick(rocks),
        top: rocks[2],
        tall: d.between(0.35, 0.65),
      });
    else scrub(edgePiece, [0, 0, 0]);
  }
}

/** What's left of those who lived here: two gate pylons astride the wash, ahead of the party. */
function ruins(
  d: Diorama,
  { wash, height }: { wash: (z: number) => number; height: (x: number, z: number) => number },
) {
  const z = d.between(-21, -16);
  const tall = d.between(7, 9.5);
  for (const side of [-1, 1]) {
    const x = wash(z) + side * d.between(3.6, 4.6);
    landmark(d, "fortressGate", {
      at: [x, height(x, z) - 0.4, z + d.between(-0.6, 0.6)],
      tall: tall * d.between(0.8, 1),
      turn: d.between(-0.2, 0.2),
    });
  }
}

export default function canyon(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const weather = pickWeather(d, {
    clear: 0.35,
    mist: 0.08,
    rain: 0.07,
    storm: 0.14,
    twoSuns: 0.18,
    eclipse: 0.1,
    aurora: 0.08,
  });
  const { spec, mood } = outdoors(d, hour, { clouds: hour !== "night", weather });
  const hazeByHour = {
    dawn: linear("#e4a68c"),
    day: linear("#e4be96"),
    dusk: linear("#d87852"),
    night: mood.haze.colour,
  };
  const desertHaze = weather === "clear" ? hazeByHour[hour] : mood.haze.colour;
  const clearGround = hour === "night" ? linear("#38241c") : linear("#b87248");
  d.light({
    ...mood,
    rim: Math.min(1, mood.rim + 0.28),
    haze: { ...mood.haze, colour: desertHaze, density: mood.haze.density * 0.72 },
    ambience: {
      ...mood.ambience,
      ground: weather === "clear" ? clearGround : mood.ambience.ground,
    },
  });
  sky(d, spec);
  // The arch stands to the other side of the picture from the sun or moon.
  const away = awayFromLight(spec);

  const bend = away * d.between(1.8, 3.6);
  const phase = d.between(0, 6);
  const wash = (z: number) => Math.sin(z * 0.065 + phase) * bend - Math.sin(phase) * bend;
  const lumps = d.roll(9999);
  const hasOasis = d.random() < 0.55;
  const poolZ = d.between(-15, -10);
  const poolX = wash(poolZ) + d.between(-1.6, 1.6);
  const height = (x: number, z: number) => {
    const off = Math.abs(x - wash(z));
    const dunes = Math.sin(x * 0.25 + z * 0.18 + phase) * 0.24;
    const basin = hasOasis
      ? Math.exp(-(((x - poolX) / 2.75) ** 2 + ((z - poolZ) / 3.65) ** 2)) * 1.15
      : 0;
    return relief([x, z], lumps, 0.62) + dunes + Math.max(0, off - 4.6) ** 1.3 * 0.15 - basin;
  };
  const sandLight = linear("#d8a46c");
  const sandWarm = linear("#b87244");
  const wetSand = linear("#724c32");
  const rocks = SANDSTONE.map((hex) => linear(hex));
  const banded = strata(rocks, d.between(1.1, 1.9), {
    tilt: d.between(-0.08, 0.08),
    seed: d.roll(999),
    sharp: true,
  });

  ground(d, {
    height,
    near: 14,
    far: FAR - 8,
    width: 66,
    finish: "earth",
    colour: (at) => {
      const off = Math.abs(at[0] - wash(at[2]));
      const grain = fbm(at[0] * 0.24, at[2] * 0.24, lumps + 1);
      let base = blend(sandWarm, sandLight, grain);
      if (hasOasis) {
        const pr = Math.hypot((at[0] - poolX) / 2.8, (at[2] - poolZ) / 3.7);
        if (pr < 1.25) base = blend(wetSand, base, Math.max(0, (pr - 0.72) / 0.53));
      }
      return off > 4.2 ? blend(base, rocks[2]!, Math.min(0.75, (off - 4.2) / 6.5)) : base;
    },
  });

  // Layered cliff mesas & sculpted sandstone needle spires flanking the outer thirds (top-centre open).
  for (let z = -6; z > FAR; z -= d.between(8, 12)) {
    for (const side of [-1, 1] as const) {
      const x = wash(z) + side * d.between(10, 14.5);
      if (d.random() < 0.45) {
        const spire = d.piece([x, height(x, z) - 2.2, z]);
        spire.body.rotation.y = d.between(0, Math.PI * 2);
        const s = d.between(0.95, 1.45);
        spire.body.scale.set(s, s, s);
        placePart(spire, landmarks, "canyonSpire");
      } else {
        mesa(d, [x, height(x, z) - 1.2, z], {
          radius: d.between(3.4, 6.2),
          tall: d.between(8.5, 15.5),
          paint: banded,
        });
      }
    }
  }
  for (const bx of [-24, -14, 14, 24]) {
    mesa(d, [bx + d.between(-3, 3), -1, FAR - d.between(6, 14)], {
      radius: d.between(6, 10),
      tall: d.between(11, 18),
      paint: banded,
    });
  }

  // Wide sculpted sandstone arch framing the canyon below the top-centre UI space.
  const archZ = d.between(-25, -19);
  d.feature = stoneArch(d, archZ, {
    span: d.between(10.8, 13.8),
    height: d.between(7.2, 8.8),
  });

  if (hasOasis) oasisPool(d, { poolX, poolZ, hour, height, rocks });

  // Sculpted sandstone hero boulders and desert scrub along the wash margins.
  for (let index = 0; index < 22; index++) {
    const z = d.between(-32, 2);
    const side: -1 | 1 = d.random() < 0.5 ? -1 : 1;
    const x = wash(z) + side * d.between(2.2, 7.5);
    const piece = d.piece([x, height(x, z) - 0.08, z]);
    if (d.random() < 0.55) {
      const s = d.between(0.45, 1.35);
      const stone = d.pick(rocks);
      rock(piece, {
        size: s,
        tall: d.between(0.7, 1.15),
        colour: stone,
        top: blend(stone, sandLight, 0.6),
      });
    } else {
      scrub(piece, [0, 0, 0]);
    }
  }

  ruins(d, { wash, height });

  applyWeather(d, weather, { mood, ground: (z) => height(wash(z), z) });
  // Sand streaming low along the wash, and dust turning in the light above it.
  const sand = scale(sandLight, hour === "night" ? 0.1 : 0.5);
  mistBanks(d, {
    tones: { lit: blend(airTones(mood).lit, sand, 0.4), shade: blend(desertHaze, sand, 0.4) },
    ground: (z) => height(wash(z), z) - 0.2,
    tall: 1.5,
    near: -7,
    count: 3,
    thick: 0.5,
  });
  dust(d, { from: [-9, 0, -20], to: [9, 6, 7], colour: dustColour(mood, 1.6) });

  // Sparse canyon beats: soaring hawk, falling sandstone pebbles, or night shooting star.
  if (hour === "night") shootingStar(d);
  distantSilhouette(d, { from: [-22, 11, -28], to: [22, 13, -24], kind: "wing" });
  fallingDebris(d, { at: [wash(-14) + 5.5, 6.5, -14], colour: rocks[0]!, drop: 6.5, count: 6 });

  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = wash(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-11 - d.random() * 5, d.between(-1.4, 1.4)), { soil: true });
  d.aside = [0.8, 1.9];
  d.above = [0.9, 1.7];
  d.third = 0.36;
  d.pullback = [5.8, 8.4];
  party(d, [spot(-0.6, -1), spot(-2.4, 0.9), spot(-4.6, -0.6), spot(-6.8, 0.8)], {
    seed,
    daylight: hour === "day",
    formations: ["column", "camp", "huddle"],
    scouts: Array.from({ length: 12 }, (): Vec3 => {
      const z = d.between(-28, -9);
      return [wash(z) + d.between(-3.5, 3.5), height(wash(z), z) + d.between(1.4, 4.2), z];
    }),
  });
}
