/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cylinder, plane } from "./solids";
import { flashAt } from "./diorama";
import type { Diorama } from "./diorama";
import { halo } from "./fire";
import { linear, spanning } from "./kit";
import type { Vec3 } from "./kit";
import type { Weather } from "./sky";
import { scale } from "./vec";

/*
 * Weather across the outdoor dioramas: rain slanting through the air,
 * thunderstorms wired to `d.flashSun()` with forked lightning bolts and sky
 * flash, low ground mist drifting over the earth, autumn leaves, and
 * celestial weathers (two coloured suns, solar eclipse, aurora).
 */

export interface WeatherOdds {
  clear?: number;
  mist?: number;
  rain?: number;
  storm?: number;
  twoSuns?: number;
  eclipse?: number;
  aurora?: number;
  fireworks?: number;
}

/** Picks a weather kind for an outdoor scene from relative weights. */
export function pickWeather(
  d: Diorama,
  {
    clear = 0.26,
    mist = 0.14,
    rain = 0.12,
    storm = 0.12,
    twoSuns = 0.1,
    eclipse = 0.08,
    aurora = 0.1,
    fireworks = 0.08,
  }: WeatherOdds = {},
): Weather {
  const entries: readonly (readonly [Weather, number])[] = [
    ["clear", clear],
    ["mist", mist],
    ["rain", rain],
    ["storm", storm],
    ["twoSuns", twoSuns],
    ["eclipse", eclipse],
    ["aurora", aurora],
    ["fireworks", fireworks],
  ];
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = d.random() * total;
  for (const [kind, weight] of entries) {
    roll -= weight;
    if (roll < 0) return kind;
  }
  return "clear";
}

/** Falling rain streaks slanted along their velocity vector, broadened so they read cleanly as strokes. */
function rainStreaks(d: Diorama, { storm = false, wind = 1 }: { storm?: boolean; wind?: -1 | 1 }) {
  const count = storm ? 28 : 20;
  const fallSlope = wind * (storm ? 0.22 : 0.11) * 0.8;
  const fallAngle = Math.atan(fallSlope);
  // Alternate cool cyan-silver and warm-caught rain streaks for multicolour light play.
  const coolDrop = storm ? linear("#7cc4f0") : linear("#90c8e8");
  const warmDrop = storm ? linear("#e09c68") : linear("#f0bc88");
  for (let index = 0; index < count; index++) {
    const z = d.between(-22, 3);
    const xBase = d.between(-13, 13);
    const piece = d.piece([xBase, 0, z]);
    const streak = piece.part();
    const length = d.between(storm ? 1.1 : 0.75, storm ? 1.75 : 1.25);
    const dropColour = index % 3 === 0 ? warmDrop : coolDrop;
    streak.sheen(box({ width: 0.036, height: length, depth: 0.024 }), dropColour, {
      turn: [0, 0, fallAngle],
    });
    const speed = d.between(storm ? 11 : 8, storm ? 16 : 12);
    const phase = d.between(0, 14);
    const span = 14;
    d.onPose((seconds) => {
      const y = span - ((seconds * speed + phase) % span);
      streak.hinge.position.set(fallSlope * (span - y), y - 1, 0);
    });
  }
}

/** A jagged forked lightning bolt + broad sky flash synced with `d.flashSun()`. */
function lightningSkyFlash(d: Diorama) {
  d.flashSun();
  const flash = d.skyPiece();
  const boltX = d.between(-32, 32);
  const sheet = flash.part([boltX * 0.4, 26, -74.5]);
  sheet.sheen(halo(68, linear("#78d4ff"), 1.5), "own");
  sheet.sheen(halo(44, linear("#c67cff"), 1.7), "own", { at: [-14, -4, 0.05] });

  // Jagged branching lightning bolt tearing down from the storm deck.
  const bolt = flash.part([boltX, 42, -73.8]);
  const coreCol = scale(linear("#e8f8ff"), 4.2);
  const glowCol = scale(linear("#68c4ff"), 2.2);
  let cur: Vec3 = [0, 0, 0];
  for (let seg = 0; seg < 7; seg++) {
    const next: Vec3 = [cur[0] + d.between(-3.4, 3.4), cur[1] - d.between(4.2, 6.2), 0];
    const radius = 0.34 - seg * 0.03;
    bolt.glow(
      spanning(
        (length) =>
          cylinder({
            radiusTop: radius,
            radiusBottom: radius * 0.85,
            height: length,
            radialSegments: 5,
          }),
        cur,
        next,
      ),
      coreCol,
    );
    bolt.sheen(
      spanning(
        (length) =>
          cylinder({
            radiusTop: radius * 3.2,
            radiusBottom: radius * 2.8,
            height: length,
            radialSegments: 5,
          }),
        cur,
        next,
      ),
      glowCol,
    );
    if (seg === 2 || seg === 4) {
      const forkDir = seg === 2 ? -1 : 1;
      const forkMid: Vec3 = [next[0] + forkDir * d.between(3.2, 5.5), next[1] - d.between(3, 5), 0];
      const forkEnd: Vec3 = [
        forkMid[0] + forkDir * d.between(2.5, 4.5),
        forkMid[1] - d.between(3.5, 5.5),
        0,
      ];
      for (const [from, to, w] of [
        [next, forkMid, 0.2],
        [forkMid, forkEnd, 0.13],
      ] as const) {
        bolt.glow(
          spanning(
            (length) =>
              cylinder({ radiusTop: w, radiusBottom: w * 0.75, height: length, radialSegments: 4 }),
            from,
            to,
          ),
          coreCol,
        );
        bolt.sheen(
          spanning(
            (length) =>
              cylinder({
                radiusTop: w * 3,
                radiusBottom: w * 2.4,
                height: length,
                radialSegments: 4,
              }),
            from,
            to,
          ),
          glowCol,
        );
      }
    }
    cur = next;
  }

  flash.finish();
  d.onPose((seconds) => {
    const level = Math.max(0, flashAt(seconds) - 0.05);
    const active = level > 0.04;
    sheet.body.visible = active;
    bolt.body.visible = level > 0.18;
    if (active) {
      const s = 0.6 + level * 0.45;
      sheet.body.scale.set(s, s, 1);
    }
  });
}

/** Soft ribbons of ground mist drifting lazily across the scene, with warm/cool chromatic split. */
export function groundMist(
  d: Diorama,
  {
    height = () => 0,
    colour = linear("#9cb4c8"),
    accentColour = linear("#d88a64"),
    count = 8,
    near = -2,
    far = -26,
    wind = 1,
  }: {
    height?: (x: number, z: number) => number;
    colour?: Vec3;
    accentColour?: Vec3;
    count?: number;
    near?: number;
    far?: number;
    wind?: -1 | 1;
  } = {},
) {
  for (let index = 0; index < count; index++) {
    const z = d.between(far, near);
    const startX = d.between(-14, 14);
    const y = height(startX, z) + d.between(0.4, 1.8);
    const piece = d.piece([0, y, z]);
    const wisp = piece.part();
    const radius = d.between(2.8, 5.6);
    const tint = index % 3 === 0 ? accentColour : colour;
    wisp.sheen(halo(radius, [tint[0] * 0.16, tint[1] * 0.16, tint[2] * 0.16], 1.7), "own", {
      size: [1.9, 0.38, 1],
    });
    const speed = d.between(0.25, 0.65);
    const phase = d.between(0, 20);
    d.onPose((seconds) => {
      const span = 32;
      const x = ((((startX + seconds * speed * wind + span / 2) % span) + span) % span) - span / 2;
      wisp.hinge.position.set(x, Math.sin(seconds * 0.4 + phase) * 0.18, 0);
    });
  }
}

/** Autumn leaves fluttering and spiralling down across the clearing as bold painterly dabs. */
export function fallingLeaves(
  d: Diorama,
  {
    colours,
    height = () => 0,
    count = 14,
    wind = 1,
  }: {
    colours: readonly Vec3[];
    height?: (x: number, z: number) => number;
    count?: number;
    wind?: -1 | 1;
  },
) {
  for (let index = 0; index < count; index++) {
    const z = d.between(-20, 2);
    const xBase = d.between(-10, 10);
    const floor = height(xBase, z);
    const piece = d.piece([xBase, floor, z]);
    const leaf = piece.part();
    const size = d.between(0.11, 0.19);
    leaf.solid(plane({ width: size, height: size * 1.4 }), d.pick(colours), { finish: "foliage" });
    const speed = d.between(0.45, 0.9);
    const phase = d.between(0, 12);
    const sway = d.between(0.4, 1.1);
    const drop = d.between(6, 10);
    d.onPose((seconds) => {
      const t = ((seconds * speed + phase) % drop) / drop;
      const y = (1 - t) * drop;
      leaf.hinge.position.set(
        wind * t * 3.2 + Math.sin(seconds * 2.1 + phase) * sway,
        y,
        Math.cos(seconds * 1.5 + phase) * 0.4,
      );
      leaf.body.rotation.set(
        seconds * 1.9 + phase,
        seconds * 2.4 + phase,
        Math.sin(seconds * 2.6 + phase) * 0.9,
      );
    });
  }
}

const FIREWORK_COLOURS = ["#ff3868", "#36ffa8", "#4ab8ff", "#ffd23c", "#d264ff"];

/** Staggered multicolour firework bursts exploding across a dark sky and flashing the scene below. */
function fireworksShow(d: Diorama) {
  const skyShow = d.skyPiece();
  const bursts = FIREWORK_COLOURS.map((hex, index) => {
    const col = linear(hex);
    const bx = (index - 2) * 18 + d.between(-6, 6);
    const by = d.between(18, 38);
    const ring = skyShow.part([bx, by, -73.6 + index * 0.04]);
    const coreCol = scale(col, 4.4);
    const haloCol = scale(col, 1.8);
    ring.sheen(halo(16, haloCol, 1.7), "own");
    const rays = 10;
    for (let r = 0; r < rays; r++) {
      const ang = (r / rays) * Math.PI * 2 + d.between(-0.12, 0.12);
      const len = d.between(5.5, 9.2);
      const inner: Vec3 = [Math.cos(ang) * 1.4, Math.sin(ang) * 1.4, 0];
      const outer: Vec3 = [Math.cos(ang) * len, Math.sin(ang) * len, 0];
      ring.glow(
        spanning(
          (length) =>
            cylinder({ radiusTop: 0.34, radiusBottom: 0.14, height: length, radialSegments: 4 }),
          inner,
          outer,
        ),
        coreCol,
      );
    }
    const light = d.pointLight([bx * 0.45, 16, -24], col, {
      strength: 18,
      reach: 54,
      kind: "steady",
    });
    return {
      ring,
      light,
      baseY: by,
      period: d.between(4.8, 7.2),
      offset: index * 1.35 + d.between(0, 1.2),
    };
  });
  skyShow.finish();
  d.onPose((seconds) => {
    for (const burst of bursts) {
      const cycle = ((seconds + burst.offset) % burst.period) / burst.period;
      const active = cycle < 0.44;
      burst.ring.body.visible = active;
      if (!active) {
        burst.light.intensity = 0;
        continue;
      }
      const t = cycle / 0.44;
      const expand = 0.12 + (1 - (1 - t) ** 2.4) * 1.25;
      const fade = Math.sin(Math.min(1, t / 0.14) * (Math.PI / 2)) * (1 - t) ** 1.35;
      burst.ring.body.scale = expand;
      burst.ring.hinge.position.y = burst.baseY - t * t * 3.8;
      burst.light.intensity *= fade;
    }
  });
}

/** Adds the visual particles and lightning effects for `weather` to `d`. */
export function applyWeather(
  d: Diorama,
  weather: Weather,
  {
    height = () => 0,
    mistColour = linear("#9cb4c8"),
    wind = d.random() < 0.5 ? -1 : 1,
  }: { height?: (x: number, z: number) => number; mistColour?: Vec3; wind?: -1 | 1 } = {},
) {
  switch (weather) {
    case "mist": {
      groundMist(d, { height, colour: mistColour, wind });
      break;
    }
    case "rain": {
      rainStreaks(d, { storm: false, wind });
      groundMist(d, { height, colour: mistColour, count: 5, wind });
      break;
    }
    case "storm": {
      rainStreaks(d, { storm: true, wind });
      lightningSkyFlash(d);
      groundMist(d, { height, colour: mistColour, count: 6, wind });
      break;
    }
    case "fireworks": {
      fireworksShow(d);
      break;
    }
    default: {
      break;
    }
  }
}
