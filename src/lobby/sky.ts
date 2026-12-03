/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Sculptor } from "./sculpt";
import type { Light } from "./sceneRecipe";
import { add, hex, MOTION, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * The sky over an open scene, far off beyond everything else. By night,
 * crisp multi-tinted stars and a luminous moon with high cloud wisps; at dusk,
 * layered amber-to-rose horizon washes over the setting sun; by day, clear
 * sky with soft sunlit clouds and atmospheric horizon mist.
 */

export type Hour = "day" | "dusk" | "night";

/** What time of day it is in an open scene. */
export const hourOf = (random: () => number): Hour => {
  const roll = random();
  if (roll < 0.45) return "night";
  return roll < 0.7 ? "dusk" : "day";
};

const MOONLIGHT = scale([0.45, 0.58, 1], 1.6);
const STAR_TINTS: readonly Vec3[] = [
  [0.85, 0.92, 1.15],
  [1.05, 0.98, 0.85],
  [0.72, 0.85, 1.2],
  [1.1, 0.88, 0.72],
];

export interface Sky {
  light: Light | undefined;
  colour: Vec3 | undefined;
  ambient: Vec3 | undefined;
}

interface Place {
  middle: number;
  far: number;
  stars?: number;
  low?: number;
  hour: Hour;
}

/** Crisp stars scattered across the sky, capped cleanly regardless of sky distance. */
function stars(
  { random, spread, pick, speck }: Sculptor,
  { middle, far, low = 10 }: Place,
  count: number,
) {
  const off = 5.2 - far;
  const wide = off * 1.15;
  const high = off * 0.52;
  const many = Math.min(200, Math.round(count * Math.min(1.3, off / 56)));
  for (let index = 0; index < many; index++) {
    const bright = random() ** 3;
    const tint = pick(STAR_TINTS);
    speck(
      [middle + spread(wide), low + random() * high, far - random() * 6],
      off * (0.0011 + bright * 0.0018),
      scale(tint, 1.6 + bright * 2.6),
      0.92,
      { motion: MOTION.twinkle, phase: random() },
    );
  }
}

/** Layered painterly horizon washes: wide horizontal bands fading smoothly upward. */
function horizon(
  { random, spread, speck }: Sculptor,
  { middle, far, low = 10 }: Place,
  [lowColour, highColour]: readonly [Vec3, Vec3],
) {
  const bands = 3;
  const perBand = 10;
  for (let band = 0; band < bands; band++) {
    const t = band / (bands - 1);
    const y = low - 1.5 + t * 7.5;
    const colour: Vec3 = [
      lowColour[0] + (highColour[0] - lowColour[0]) * t,
      lowColour[1] + (highColour[1] - lowColour[1]) * t,
      lowColour[2] + (highColour[2] - lowColour[2]) * t,
    ];
    for (let i = 0; i < perBand; i++) {
      const u = (i + 0.5) / perBand - 0.5;
      speck(
        [middle + u * 130 + spread(5), y + spread(1.4), far - 1 - random() * 3],
        [10 + random() * 5, 3.2 + t * 2.2, 4],
        scale(colour, 1 - t * 0.35),
        0.52 - t * 0.14,
      );
    }
  }
}

/** A few elongated high-altitude cloud wisps catching sun or moonlight. */
function clouds(
  { random, spread, speck }: Sculptor,
  { middle, far, low = 10 }: Place,
  { colour, opacity }: { colour: Vec3; opacity: number },
) {
  const count = 4 + Math.floor(random() * 3);
  for (let c = 0; c < count; c++) {
    const cx = middle + spread(48);
    const cy = low + 7 + random() * 14;
    const cz = far - 1 - random() * 3;
    const puffs = 4 + Math.floor(random() * 3);
    for (let p = 0; p < puffs; p++) {
      const u = (p / (puffs - 1) - 0.5) * 2;
      const arch = 1 - u * u * 0.65;
      speck(
        [cx + u * (5 + random() * 3), cy + arch * 1.1 + spread(0.4), cz],
        [3.5 + arch * 2.5, 0.9 + arch * 0.7, 2],
        scale(colour, 0.75 + arch * 0.35),
        opacity * arch,
      );
    }
  }
}

/** Lays the sky out around `middle`, across, at depth `far`, for the hour. */
export function sky(sculpt: Sculptor, place: Place): Sky {
  const { random, spread, speck } = sculpt;
  const { middle, far, low = 10, hour } = place;
  if (hour === "day") {
    horizon(sculpt, place, [
      [0.08, 0.09, 0.11],
      [0.03, 0.04, 0.06],
    ]);
    clouds(sculpt, place, { colour: [0.16, 0.17, 0.2], opacity: 0.32 });
    return {
      light: {
        at: [middle + spread(40), 70, 30],
        colour: scale([1.5, 1.4, 1.2], 1.3),
        reach: 200,
        period: 60,
        scouts: [],
      },
      colour: hex(random() < 0.5 ? "#6a9ad0" : "#8aa8c8"),
      ambient: [0.1, 0.12, 0.16],
    };
  }
  if (hour === "dusk") {
    stars(sculpt, place, Math.floor((place.stars ?? 160) * 0.28));
    const warm = random() < 0.5;
    horizon(
      sculpt,
      place,
      warm
        ? [
            [0.28, 0.11, 0.035],
            [0.1, 0.04, 0.08],
          ]
        : [
            [0.24, 0.07, 0.09],
            [0.08, 0.04, 0.1],
          ],
    );
    clouds(sculpt, place, {
      colour: warm ? [0.22, 0.09, 0.05] : [0.18, 0.07, 0.1],
      opacity: 0.34,
    });
    const sun: Vec3 = [middle + spread(18), low + 0.6 + random() * 2, far + 2];
    speck(sun, 1.5, [2.6, 1.4, 0.55], 1);
    speck(sun, 5.2, [0.55, 0.22, 0.06], 0.6);
    return {
      light: {
        at: add(sun, [0, 8, 30]),
        colour: scale([1.4, 0.6, 0.25], 1.3),
        reach: 140,
        period: 50,
        scouts: [],
      },
      colour: hex(warm ? "#26203d" : "#2e2438"),
      ambient: [0.035, 0.03, 0.045],
    };
  }
  stars(sculpt, place, place.stars ?? 170);
  if (random() < 0.2) return { light: undefined, colour: undefined, ambient: undefined };
  const moon: Vec3 = [middle + spread(14), low + 1.5 + random() * 5, far + 2];
  const size = 0.95 + random() * 0.75;
  speck(moon, size, [2.3, 2.4, 2.5], 1);
  speck(moon, size * 2.4, [0.32, 0.38, 0.52], 0.6);
  speck(moon, size * 6.5, [0.08, 0.11, 0.18], 0.45);
  clouds(sculpt, place, { colour: [0.04, 0.055, 0.09], opacity: 0.22 });
  return {
    light: { at: add(moon, [0, 20, 22]), colour: MOONLIGHT, reach: 95, period: 40, scouts: [] },
    colour: undefined,
    ambient: undefined,
  };
}
