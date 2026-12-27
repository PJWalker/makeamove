/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { cylinder, plane } from "../diorama/solids";
import { distantSilhouette, fallingDebris, shootingStar } from "../diorama/beats";
import type { Diorama, Mood } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, placed, shade, spanning } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { TORCHLIGHT } from "../diorama/fire";
import { landmark } from "../diorama/landmarks";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { lumpy, snowCap } from "../diorama/props";
import { rock } from "../diorama/rocks";
import strays from "../diorama/strays";
import { pine } from "../diorama/trees";
import { awayFromLight, HOURS, outdoors, sky } from "../diorama/sky";
import { airTones, dustColour, snowfall } from "../diorama/air";
import { cloudSea } from "../diorama/vapour";
import { applyWeather, pickWeather } from "../diorama/weather";
import { scouting } from "./common";

/*
 * High in the mountains: the party climbing a snowy ridge between crags,
 * past a cairn strung with prayer flags snapping in the wind, snow blowing
 * across, snow-laden pines down the slopes, and range after range of peaks
 * fading into the distance; by night, an aurora over them.
 */

const FAR = -44;
const SNOW = linear("#eef3fa");
const STONE = ["#5a5666", "#4a4656", "#6e6a78"];
const FLAGS = ["#2a5ad0", "#f0f0e8", "#d0302a", "#30a050", "#f0c030"];

/**
 * A true 3D range of mountain peaks extending backwards in depth: pyramidal
 * summits, jagged ridge crests, glacial saddles and snow-filled gullies that
 * catch directional sun or moonlight and atmospheric haze.
 */
function range(
  piece: Piece,
  {
    width,
    depth,
    tall,
    rock: colour,
    snow: lit,
  }: { width: number; depth: number; tall: number; rock: Vec3; snow: Vec3 },
) {
  const d = piece.diorama;
  const peaks = Array.from({ length: Math.round(width / 15) }, (_, index) => ({
    x: -width / 2 + (index + d.between(0.2, 0.8)) * 15,
    z: d.between(-depth * 0.25, depth * 0.25),
    y: tall * d.between(0.45, 1),
    left: d.between(0.5, 1.05),
    right: d.between(0.55, 1.3),
    slopeZ: d.between(0.85, 1.45),
  }));
  const seed = d.roll(9999);
  /** Sharp crests running every way, as frost and ice cut them, 0 to 1. */
  const crests = (x: number, z: number, layer: number) =>
    (1 - Math.abs(fbm(x, z, seed + layer) * 2 - 1)) ** 2;
  const heightAt = (x: number, z: number) => {
    // Wander off the straight, so no slope runs true.
    const wx = x + (fbm(x * 0.09, z * 0.09, seed + 1) - 0.5) * 9;
    const wz = z + (fbm(x * 0.09, z * 0.09, seed + 2) - 0.5) * 9;
    let peakY = tall * 0.08;
    for (const peak of peaks) {
      const dx = Math.abs(wx - peak.x) * (wx < peak.x ? peak.left : peak.right);
      const dz = Math.abs(wz - peak.z) * peak.slopeZ;
      peakY = Math.max(peakY, peak.y - Math.hypot(dx, dz * 0.95));
    }
    const edgeFade = Math.max(0, 1 - (Math.abs(z) / (depth * 0.52)) ** 2.2);
    // A high pass dipping in the middle, so tall peaks stand to left and right and the sky there stays open.
    const passDip = 1 - 0.5 * Math.exp(-((x / 20) ** 2));
    const up = Math.min(1, peakY / tall);
    const crag =
      (crests(wx * 0.09, wz * 0.09, 3) - 0.35) * tall * 0.3 +
      (crests(wx * 0.22, wz * 0.22, 4) - 0.35) * tall * 0.15 * (0.4 + up) +
      (crests(wx * 0.55, wz * 0.55, 5) - 0.35) * tall * 0.055;
    return -34 + 30 * edgeFade + Math.max(0, (peakY * passDip + crag) * edgeFade);
  };
  const sheet = plane({
    width,
    height: depth,
    widthSegments: Math.round(width * 1.25),
    heightSegments: 30,
  });
  sheet.rotateX(-Math.PI / 2);
  sheet.moved(([x, , z]) => [x, heightAt(x, z), z]).computeNormals();
  sheet.paint(([x, y, z], index) => {
    const [, up] = sheet.normalAt(index);
    const row = Math.min(1, Math.max(0, (y + 10) / (tall + 6)));
    const patch = fbm(x * 0.3, z * 0.3, seed + 7) - 0.5;
    // Snow lies on whatever isn't too steep to hold it, the more so the higher up.
    const snow = Math.min(1, Math.max(0, (up - 0.62 + row * 0.24 + patch * 0.5) * 3.4));
    const bare = blend(shade(colour, -0.4), colour, row ** 0.7);
    return blend(bare, blend(shade(lit, -0.3), lit, row), snow);
  });
  piece.solid(sheet, "own", { finish: "stone" });
}

/** A cairn of flat stones, piled one on another, each capped with snow. */
function cairn(piece: Piece) {
  const d = piece.diorama;
  const stones = STONE.map((hex) => linear(hex));
  let y = 0;
  for (let index = 0; index < 7; index++) {
    const size = 0.55 - index * 0.06;
    const tall = d.between(0.16, 0.26);
    const stone = placed(
      lumpy(icosahedron({ radius: size, detail: 2 }), 0.15, { seed: d.roll(999) }),
      {
        at: [d.between(-0.05, 0.05), y + tall / 2, 0],
        size: [1, tall / size, d.between(0.8, 1)],
        turn: [0, d.between(0, 3), d.between(-0.1, 0.1)],
      },
    );
    piece.solid(stone, d.pick(stones), { finish: "stone" });
    const cap = snowCap(stone, {
      colour: SNOW,
      thickness: index === 6 ? 0.075 : 0.045,
      threshold: 0.45,
      seed: d.roll(999),
    });
    if (cap) piece.solid(cap, "own", { finish: "snow" });
    y += tall * 0.9;
  }
  return y;
}

/** A line of prayer flags from `from` to `to`, sagging, each flag snapping in the wind. */
function flags(piece: Piece, from: Vec3, to: Vec3) {
  const d = piece.diorama;
  const colours = FLAGS.map((hex) => linear(hex));
  const count = 14;
  for (let index = 0; index < count; index++) {
    const along = (index + 0.5) / count;
    const sag = Math.sin(along * Math.PI) * 0.5;
    const at: Vec3 = [
      from[0] + (to[0] - from[0]) * along,
      from[1] + (to[1] - from[1]) * along - sag,
      from[2] + (to[2] - from[2]) * along,
    ];
    const flag = piece.part(at);
    flag.solid(plane({ width: 0.22, height: 0.28 }), colours[index % colours.length]!, {
      at: [0, -0.14, 0],
      turn: [0, Math.atan2(to[0] - from[0], to[2] - from[2]) + Math.PI / 2, 0],
      finish: "velvet",
    });
    const phase = index * 0.7;
    d.onPose((seconds) => {
      flag.body.rotation.x =
        0.35 + Math.sin(seconds * 7 + phase) * 0.15 + Math.sin(seconds * 2.3 + phase) * 0.12;
    });
  }
  // The line itself, in two halves meeting at the sag.
  const middle: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 0.5, (from[2] + to[2]) / 2];
  for (const [a, b] of [
    [from, middle],
    [middle, to],
  ] as const) {
    piece.solid(
      spanning(
        (long) =>
          cylinder({ radiusTop: 0.008, radiusBottom: 0.008, height: long, radialSegments: 3 }),
        a,
        b,
      ),
      linear("#3a302a"),
    );
  }
}

/**
 * Where the ridge leads, just to `side` of it: a castle keeping the pass, or
 * the towers of one long fallen. Returns the point to frame.
 */
function pass(
  d: Diorama,
  {
    ridge,
    height,
    side,
  }: { ridge: (z: number) => number; height: (x: number, z: number) => number; side: number },
) {
  const farZ = d.between(-36, -30);
  const farX = ridge(farZ) + side * d.between(4, 6);
  const turn = d.between(-0.6, 0.6);
  if (d.random() < 0.5) {
    return landmark(d, "hilltopCastle", {
      at: [farX, height(farX, farZ) - 1.5, farZ],
      tall: d.between(13, 18),
      turn,
    });
  }
  const nearZ = farZ + d.between(6, 9);
  const nearX = ridge(nearZ) - side * d.between(3, 4.5);
  landmark(d, "ruinedTowerBroken", {
    at: [nearX, height(nearX, nearZ) - 0.4, nearZ],
    tall: d.between(5.5, 7.5),
    turn: d.between(0, Math.PI * 2),
  });
  return landmark(d, "ruinedTowerTall", {
    at: [farX, height(farX, farZ) - 0.6, farZ],
    tall: d.between(9, 12),
    turn,
  });
}

/** Snow blowing across the ridge on the wind, harder in a storm. */
function blowingSnow(
  d: Diorama,
  { mood, wind, storm }: { mood: Mood; wind: -1 | 1; storm: boolean },
) {
  snowfall(d, {
    from: [-24, -6, -34],
    to: [24, 13, 9],
    wind: [wind * (storm ? 6 : 1.7), storm ? -1.6 : -0.7, 0.3],
    heavy: storm,
    colour: blend(SNOW, dustColour(mood), 0.5),
  });
}

export default function mountain(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const weather = pickWeather(d, { clear: 0.5, mist: 0.25, rain: 0, storm: 0.25 });
  const { spec, mood } = outdoors(d, hour, { aurora: hour === "night", weather });
  d.light({
    ...mood,
    ...(mood.sun
      ? { sun: { ...mood.sun, strength: mood.sun.strength * (hour === "night" ? 0.9 : 0.72) } }
      : {}),
    ambience: {
      ...mood.ambience,
      sky: blend(mood.ambience.sky, linear("#6880b8"), 0.25),
      strength: mood.ambience.strength * 0.72,
    },
    rim: Math.min(1, mood.rim + 0.22),
    haze: { ...mood.haze, density: mood.haze.density * 0.8 },
  });
  sky(d, { ...spec, horizon: -22 });
  const bend = d.between(1.5, 3) * (d.random() < 0.5 ? -1 : 1);
  const phase = d.between(0, 6);
  const ridge = (z: number) => Math.sin(z * 0.06 + phase) * bend - Math.sin(phase) * bend;
  const lumps = d.roll(9999);
  // The ridge climbs steeply away with wind-sculpted drifts and rugged crags, falling off sharply to either side.
  const height = (x: number, z: number) => {
    const off = Math.abs(x - ridge(z));
    const drift = Math.sin(z * 0.32 + x * 0.18 + phase) * 0.28;
    return -z * 0.08 + relief([x, z], lumps, 1.28) + drift - Math.max(0, off - 2.3) ** 1.4 * 0.38;
  };
  const stones = STONE.map((hex) => linear(hex));
  ground(d, {
    height,
    width: 60,
    near: 14,
    far: FAR - 4,
    finish: "snow",
    colour: (at, up) => {
      // Impressionist snow: warm cream sunlit crests, cool blue-violet drifts, bare slate rock on steep crags.
      const bare = Math.min(
        1,
        Math.max(0, (0.82 - up) * 5 + (fbm(at[0] * 0.5, at[2] * 0.5, lumps + 1) - 0.5)),
      );
      const drift = fbm(at[0] * 0.28, at[2] * 0.28, lumps + 2);
      const warmSnow = blend(linear("#dcd2c4"), linear("#7088be"), drift * 0.78);
      return blend(warmSnow, stones[1]!, bare);
    },
  });
  // Ranges of peaks behind, each farther and paler than the last.
  const [rockHex, snowHex] = (
    {
      dawn: ["#5e526e", "#f4d8d0"],
      day: ["#56627e", "#e4ecf6"],
      dusk: ["#5a3c58", "#f2b49a"],
      night: ["#1e2644", "#5c6c9c"],
    } as const
  )[hour];
  const [rangeRock, rangeSnow] = [linear(rockHex), linear(snowHex)];
  for (const [index, z] of [-52, -62, -72].entries()) {
    const piece = d.piece([d.between(-10, 10), -11 + index * 2.5, z]);
    const far = (index + 1) * 0.22;
    range(piece, {
      width: 220,
      depth: 22 + index * 6,
      tall: 14 + index * 7,
      rock: blend(rangeRock, mood.haze.colour, far),
      snow: blend(rangeSnow, mood.haze.colour, far),
    });
  }
  // A sea of cloud filling the valleys, the ridge and the peaks standing out of it.
  const air = airTones(mood, hour === "night" ? 1.5 : 1.15);
  cloudSea(d, { top: -7, ...air });
  // Crags along the ridge, and pines in the snow down the slopes.
  for (let index = 0; index < 14; index++) {
    const z = d.between(FAR * 0.8, -3);
    const x = ridge(z) + (d.random() < 0.5 ? -1 : 1) * d.between(2.8, 6);
    rock(d.piece([x, height(x, z) - 0.2, z]), {
      size: d.between(0.6, z > -10 ? 1.05 : 1.85),
      colour: shade(stones[1]!, -0.22),
      top: blend(stones[2]!, SNOW, 0.28),
      tall: d.between(1, 2.2),
      snow: SNOW,
    });
  }
  for (let index = 0; index < 22; index++) {
    const z = d.between(FAR * 0.9, -2);
    const x = ridge(z) + (d.random() < 0.5 ? -1 : 1) * d.between(6, 16);
    pine(d.piece([x, height(x, z) - 0.3, z]), {
      height: d.between(3, 6),
      leaves: linear("#2a4a40"),
      snow: true,
    });
  }
  // A cairn and weathered snow-capped alpine shrine beside the way, prayer flags strung across.
  const cairnZ = d.between(-12, -8);
  const away = awayFromLight(spec);
  const cairnSide = -away;
  const cairnX = ridge(cairnZ) + cairnSide * 1.8;
  const marker = d.piece([cairnX, height(cairnX, cairnZ), cairnZ]);
  const shrine = d.piece([
    cairnX + cairnSide * 1.35,
    height(cairnX + cairnSide * 1.35, cairnZ - 1.2) - 0.1,
    cairnZ - 1.2,
  ]);
  shrine.body.rotation.y = -cairnSide * 0.45;
  placePart(shrine, landmarks, "alpineShrine");
  d.pointLight([0, 1.45, 0], TORCHLIGHT, {
    strength: 3.8,
    reach: 8,
    period: 3.6,
    piece: shrine,
  });
  const top = cairn(marker);
  marker.solid(
    cylinder({ radiusTop: 0.03, radiusBottom: 0.04, height: 1.6, radialSegments: 5 }),
    linear("#5a3a24"),
    {
      at: [0, top + 0.6, 0],
      finish: "bark",
    },
  );
  const poleAt: Vec3 = [
    -cairnSide * 3.6,
    height(cairnX - cairnSide * 3.6, cairnZ - 3) - height(cairnX, cairnZ),
    -3,
  ];
  marker.solid(
    cylinder({ radiusTop: 0.035, radiusBottom: 0.045, height: 2.6, radialSegments: 5 }),
    linear("#5a3a24"),
    {
      at: [poleAt[0], poleAt[1] + 1.3, poleAt[2]],
      finish: "bark",
    },
  );
  flags(marker, [0, top + 1.35, 0], [poleAt[0], poleAt[1] + 2.5, poleAt[2]]);
  d.feature = pass(d, { ridge, height, side: away });
  // Snow blowing across the ridge on the wind (heavier in a storm).
  const wind: -1 | 1 = d.random() < 0.5 ? -1 : 1;
  if (weather === "storm") d.flashSun();
  else applyWeather(d, weather, { mood, ground: (z) => height(ridge(z), z) - 1.5, wind });
  if (hour === "night" && weather === "clear") shootingStar(d, { horizon: -6 });
  if (d.random() < 0.55) {
    distantSilhouette(d, {
      from: [-wind * 26, 13, -34],
      to: [wind * 26, 15, -30],
      kind: "wing",
    });
  } else {
    const z = d.between(-16, -9);
    const sx = ridge(z) + wind * 3.5;
    fallingDebris(d, { at: [sx, height(sx, z) + 3.2, z], colour: SNOW, drop: 3.4 });
  }
  blowingSnow(d, { mood, wind, storm: weather === "storm" });
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = ridge(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-14 - d.random() * 4, d.between(-1.2, 1.2)));
  // Seen from off to one side, what lies ahead on the opposite third; keep party hats below top UI.
  d.aside = [1.6, 2.8];
  d.above = [0.7, 1.35];
  d.third = 0.62;
  d.pullback = [6, 8.4];
  party(d, [spot(-0.6, -0.8), spot(-2.4, 0.8), spot(-4.6, -0.5), spot(-6.8, 0.6)], {
    seed,
    daylight: hour === "day",
    formations: ["column", "camp", "line"],
    scouts: scouting(d, ridge, { wide: 4, low: 1.5, high: 5 }).map(([x, y, z]): Vec3 => [
      x,
      y + height(x, z),
      z,
    ]),
  });
}
