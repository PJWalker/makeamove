/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  BufferAttribute,
  CylinderGeometry,
  IcosahedronGeometry,
  PlaneGeometry,
} from "three/webgpu";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { lumpy, rock } from "../diorama/props";
import strays from "../diorama/strays";
import { pine } from "../diorama/trees";
import { HOURS, outdoors, sky } from "../diorama/sky";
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
 * A far range of peaks, painted flat: a ridgeline of peaks with long
 * shoulders and steeper faces, and below it rock shading darker towards its
 * foot, with snow lying above a ragged snowline and running down gullies.
 */
function range(
  piece: Piece,
  { width, tall, rock: colour, snow: lit }: { width: number; tall: number; rock: Vec3; snow: Vec3 },
) {
  const d = piece.diorama;
  const peaks = Array.from({ length: Math.round(width / 16) }, (_, index) => ({
    x: -width / 2 + (index + d.between(0.2, 0.8)) * 16,
    y: tall * d.between(0.4, 1),
    left: d.between(0.5, 1.1),
    right: d.between(0.6, 1.4),
  }));
  const seed = d.roll(9999);
  const ridgeAt = (x: number) =>
    Math.max(
      tall * 0.12,
      ...peaks.map((peak) => peak.y - Math.abs(x - peak.x) * (x < peak.x ? peak.left : peak.right)),
    ) +
    (fbm(x * 0.15, 0, seed) - 0.5) * tall * 0.12 +
    (fbm(x * 0.6, 3, seed) - 0.5) * tall * 0.04;
  const [across, up] = [Math.round(width * 1.5), 24];
  const sheet = new PlaneGeometry(width, 1, across, up);
  const position = sheet.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  const base = -4;
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const row = position.getY(index) + 0.5;
    const top = ridgeAt(x);
    const y = base + (top - base) * row ** 0.8;
    position.setY(index, y);
    // Snow above a ragged line, and down gullies below it; rock darker towards the foot.
    const snowline = tall * (0.45 + (fbm(x * 0.2, 7, seed) - 0.5) * 0.3);
    const gully = Math.max(0, Math.sin(x * 0.45 + fbm(x * 0.08, y * 0.08, seed) * 5)) ** 2;
    const snow = Math.min(
      1,
      Math.max(0, (y - snowline) / (tall * 0.3) + gully * 0.6 - (1 - row) * 0.5),
    );
    const bare = blend(shade(colour, -0.35), colour, Math.min(1, Math.max(0, y / tall)) ** 0.7);
    colours.set(blend(bare, blend(shade(lit, -0.4), lit, row), snow), index * 3);
  }
  sheet.setAttribute("color", new BufferAttribute(colours, 3));
  // Painted as it's lit at this hour, rather than lit, as a matte painting is: it's too far off for its forms to catch the light.
  piece.glow(sheet, "own");
}

/** A cairn of flat stones, piled one on another. */
function cairn(piece: Piece) {
  const d = piece.diorama;
  const stones = STONE.map((hex) => linear(hex));
  let y = 0;
  for (let index = 0; index < 7; index++) {
    const size = 0.55 - index * 0.06;
    const tall = d.between(0.16, 0.26);
    piece.solid(
      lumpy(new IcosahedronGeometry(size, 3), 0.15, { seed: d.roll(999) }),
      d.pick(stones),
      {
        at: [d.between(-0.05, 0.05), y + tall / 2, 0],
        size: [1, tall / size, d.between(0.8, 1)],
        turn: [0, d.between(0, 3), d.between(-0.1, 0.1)],
      },
    );
    y += tall * 0.9;
  }
  piece.solid(new BoxGeometry(0.25, 0.08, 0.2), SNOW, { at: [0, y + 0.02, 0] });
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
    flag.solid(new PlaneGeometry(0.22, 0.28), colours[index % colours.length]!, {
      at: [0, -0.14, 0],
      turn: [0, Math.atan2(to[0] - from[0], to[2] - from[2]) + Math.PI / 2, 0],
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
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const line = piece.part([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    line.solid(new CylinderGeometry(0.008, 0.008, long, 3), linear("#3a302a"));
    line.body.lookAt(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    line.body.rotateX(Math.PI / 2);
  }
}

export default function mountain(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const { spec, mood } = outdoors(d, hour, { aurora: hour === "night" });
  d.light({ ...mood, haze: { ...mood.haze, density: mood.haze.density * 0.8 } });
  sky(d, { ...spec, horizon: -6 });
  const bend = d.between(1.5, 3) * (d.random() < 0.5 ? -1 : 1);
  const phase = d.between(0, 6);
  const ridge = (z: number) => Math.sin(z * 0.06 + phase) * bend - Math.sin(phase) * bend;
  const lumps = d.roll(9999);
  // The ridge climbs gently away, and falls off steeply to either side.
  const height = (x: number, z: number) => {
    const off = Math.abs(x - ridge(z));
    return -z * 0.08 + relief([x, z], lumps, 0.9) - Math.max(0, off - 2.5) ** 1.4 * 0.35;
  };
  const stones = STONE.map((hex) => linear(hex));
  ground(d, {
    height,
    width: 60,
    far: FAR - 4,
    finish: "snow",
    colour: (at, up) => {
      // Snow where it lies, bare rock where the slope is too steep to hold it.
      const bare = Math.min(
        1,
        Math.max(0, (0.82 - up) * 5 + (fbm(at.x * 0.5, at.z * 0.5, lumps + 1) - 0.5)),
      );
      return blend(
        blend(SNOW, linear("#c8d4ea"), fbm(at.x * 0.3, at.z * 0.3, lumps + 2) * 0.6),
        stones[1]!,
        bare,
      );
    },
  });
  // Ranges of peaks behind, each farther and paler than the last.
  const [rockHex, snowHex] = (
    {
      day: ["#56627e", "#e4ecf6"],
      dusk: ["#5a3c58", "#f2b49a"],
      night: ["#1e2644", "#5c6c9c"],
    } as const
  )[hour];
  const [rangeRock, rangeSnow] = [linear(rockHex), linear(snowHex)];
  for (const [index, z] of [-52, -62, -72].entries()) {
    const piece = d.piece([d.between(-10, 10), -10 + index * 2.5, z]);
    const far = (index + 1) * 0.22;
    range(piece, {
      width: 150,
      tall: 13 + index * 7,
      rock: blend(rangeRock, mood.haze.colour, far),
      snow: blend(rangeSnow, mood.haze.colour, far),
    });
  }
  // Crags along the ridge, and pines in the snow down the slopes.
  for (let index = 0; index < 14; index++) {
    const z = d.between(FAR * 0.8, -3);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = ridge(z) + side * d.between(2.8, 6);
    rock(d.piece([x, height(x, z) - 0.2, z]), {
      size: d.between(0.6, 2),
      colour: shade(stones[1]!, -0.2),
      top: blend(stones[2]!, SNOW, 0.55),
      tall: d.between(1, 2.2),
    });
  }
  for (let index = 0; index < 22; index++) {
    const z = d.between(FAR * 0.9, -2);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = ridge(z) + side * d.between(6, 16);
    pine(d.piece([x, height(x, z) - 0.3, z]), {
      height: d.between(3, 6),
      leaves: linear("#2a4a40"),
      snow: true,
    });
  }
  // A cairn beside the way, prayer flags strung from it to a pole.
  const cairnZ = d.between(-12, -8);
  const cairnSide = d.random() < 0.5 ? -1 : 1;
  const cairnX = ridge(cairnZ) + cairnSide * 1.6;
  const marker = d.piece([cairnX, height(cairnX, cairnZ), cairnZ]);
  d.feature = [cairnX, height(cairnX, cairnZ) + 1.2, cairnZ];
  const top = cairn(marker);
  marker.solid(new CylinderGeometry(0.03, 0.04, 1.6, 5), linear("#5a3a24"), {
    at: [0, top + 0.6, 0],
  });
  const poleAt: Vec3 = [
    -cairnSide * 3.6,
    height(cairnX - cairnSide * 3.6, cairnZ - 3) - height(cairnX, cairnZ),
    -3,
  ];
  marker.solid(new CylinderGeometry(0.035, 0.045, 2.6, 5), linear("#5a3a24"), {
    at: [poleAt[0], poleAt[1] + 1.3, poleAt[2]],
  });
  flags(marker, [0, top + 1.35, 0], [poleAt[0], poleAt[1] + 2.5, poleAt[2]]);
  // Snow blowing across the ridge on the wind.
  const wind = d.random() < 0.5 ? -1 : 1;
  for (let index = 0; index < 70; index++) {
    const z = d.between(-24, 2);
    const flake = d.piece([0, 0, z]).part();
    flake.glow(new IcosahedronGeometry(d.between(0.015, 0.035), 0), SNOW);
    const [speed, y, offset] = [d.between(2.5, 5), d.between(0, 5), d.between(0, 40)];
    d.onPose((seconds) => {
      const across = ((seconds * speed + offset) % 40) - 20;
      flake.hinge.position.x = across * wind;
      flake.hinge.position.y =
        height(0, z) + y + Math.sin(seconds * 3 + offset) * 0.3 - across * 0.04;
    });
  }
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = ridge(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-14 - d.random() * 4, d.between(-1.2, 1.2)));
  // Seen from off to one side, what lies ahead on the opposite third.
  d.aside = [0.2, 1.5];
  d.third = 0.33;
  party(d, [spot(-0.6, -0.8), spot(-2.4, 0.8), spot(-4.6, -0.5), spot(-6.8, 0.6)], {
    seed,
    daylight: hour === "day",
    scouts: scouting(d, ridge, { wide: 4, low: 1.5, high: 5 }).map(([x, y, z]): Vec3 => [
      x,
      y + height(x, z),
      z,
    ]),
  });
}
