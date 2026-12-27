/* eslint-disable @typescript-eslint/no-magic-numbers */
import { airTones, mistBanks, rainfall } from "./air";
import { circle, cylinder, plane } from "./solids";
import { flashAt } from "./diorama";
import type { Diorama, Mood } from "./diorama";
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

/** Autumn leaves fluttering and spiralling down across the clearing. */
export function fallingLeaves(
  d: Diorama,
  {
    colours,
    height = () => 0,
    count = 24,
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
    const size = d.between(0.065, 0.13);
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

const FIREWORK_COLOURS = ["#ff3868", "#36ffa8", "#4ab8ff", "#ffd23c", "#d264ff", "#ff7838"];

/** Staggered multicolour firework bursts exploding across the visible upper sky and flashing the scene below. */
function fireworksShow(d: Diorama) {
  const skyShow = d.skyPiece();
  // Spread bursts across the central open sky window so they stay visible above horizons, trees, and canyon walls.
  const slots: readonly (readonly [number, number])[] = [
    [-14, 15],
    [-6, 19],
    [2, 13],
    [10, 18],
    [16, 14],
    [-1, 21],
  ];
  const bursts = FIREWORK_COLOURS.map((hex, index) => {
    const col = linear(hex);
    const [slotX, slotY] = slots[index] ?? [0, 16];
    const bx = slotX + d.between(-2.4, 2.4);
    const by = slotY + d.between(-1.8, 1.8);
    const ring = skyShow.part([bx, by, -73.4 + index * 0.04]);
    const coreCol = scale(col, 6.5);
    const sparkCol = scale(linear("#fff6e0"), 7.5);
    const haloCol = scale(col, 2.2);
    ring.sheen(halo(14, haloCol, 1.6), "own");
    ring.sheen(circle({ radius: 1.5, segments: 12 }), sparkCol, { at: [0, 0, 0.02] });
    const rays = 14;
    for (let r = 0; r < rays; r++) {
      const ang = (r / rays) * Math.PI * 2 + d.between(-0.1, 0.1);
      const len = d.between(6.5, 10.5);
      const inner: Vec3 = [Math.cos(ang) * 1.2, Math.sin(ang) * 1.2, 0];
      const outer: Vec3 = [Math.cos(ang) * len, Math.sin(ang) * len, 0];
      ring.sheen(
        spanning(
          (length) =>
            cylinder({ radiusTop: 0.28, radiusBottom: 0.1, height: length, radialSegments: 4 }),
          inner,
          outer,
        ),
        coreCol,
      );
      ring.sheen(circle({ radius: 0.55, segments: 8 }), sparkCol, {
        at: [outer[0], outer[1], 0.03],
      });
    }
    const baseStrength = 22;
    const light = d.pointLight([bx * 0.45, 14, -22], col, {
      strength: baseStrength,
      reach: 56,
      kind: "steady",
    });
    return {
      ring,
      light,
      baseStrength,
      baseY: by,
      period: d.between(3.4, 5.2),
      offset: index * 0.85,
    };
  });
  skyShow.finish();
  d.onPose((seconds) => {
    for (const burst of bursts) {
      const cycle = ((seconds + burst.offset) % burst.period) / burst.period;
      const active = cycle < 0.62;
      burst.ring.body.visible = active;
      if (!active) {
        burst.light.intensity = 0;
        continue;
      }
      const t = cycle / 0.62;
      const expand = 0.14 + (1 - (1 - t) ** 2.4) * 1.15;
      const fade = Math.sin(Math.min(1, t / 0.14) * (Math.PI / 2)) * (1 - t) ** 1.3;
      burst.ring.body.scale.set(expand, expand, 1);
      burst.ring.hinge.position.y = burst.baseY - t * t * 3.2;
      burst.light.intensity = burst.baseStrength * fade;
    }
  });
}

/** Adds the visual particles and lightning effects for `weather` to `d`. */
export function applyWeather(
  d: Diorama,
  weather: Weather,
  {
    mood,
    ground = 0,
    wind = d.random() < 0.5 ? -1 : 1,
  }: { mood: Mood; ground?: number | ((z: number) => number); wind?: -1 | 1 },
) {
  const mist = { tones: airTones(mood), ground, wind };
  switch (weather) {
    case "mist": {
      mistBanks(d, { ...mist, thick: 0.8, tall: 4.2, count: 8 });
      break;
    }
    case "rain": {
      rainfall(d, { heavy: false, wind });
      mistBanks(d, { ...mist, thick: 0.45 });
      break;
    }
    case "storm": {
      rainfall(d, { heavy: true, wind });
      lightningSkyFlash(d);
      mistBanks(d, { ...mist, thick: 0.5 });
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
