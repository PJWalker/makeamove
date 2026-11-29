/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Sculptor } from "./sculpt";
import type { Light } from "./sceneRecipe";
import { add, hex, MOTION, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * The sky over an open scene, far off beyond everything else. By night,
 * stars and the moon, unless clouds hide it; at dusk, the last of the sun
 * going down ahead, the sky glowing over it; by day, blue sky, and the sun
 * high behind the viewer.
 */

export type Hour = "day" | "dusk" | "night";

/** What time of day it is in an open scene. */
export const hourOf = (random: () => number): Hour => {
  const roll = random();
  if (roll < 0.45) return "night";
  return roll < 0.7 ? "dusk" : "day";
};

const MOONLIGHT = scale([0.45, 0.58, 1], 1.6);

export interface Sky {
  /** The sun or the moon's light, if it shows. */
  light: Light | undefined;
  /** The colour behind everything, if not the lobby's dark. */
  colour: Vec3 | undefined;
  /** The light falling everywhere, if the sky's is more than the scene's own. */
  ambient: Vec3 | undefined;
}

interface Place {
  /** Where the middle of the view is across, far off. */
  middle: number;
  /** How far off the sky is. */
  far: number;
  stars?: number;
  /** How high the horizon is. */
  low?: number;
  hour: Hour;
}

/** Stars scattered over the whole sky, however wide the window, `count` of them for a sky as far off as the forest's, above `low`. */
function stars(
  { random, spread, speck }: Sculptor,
  { middle, far, low = 10 }: Place,
  count: number,
) {
  // How far off the sky is from the viewer, and so how wide and high it has to reach.
  const off = 5.2 - far;
  const wide = off * 1.2;
  const high = off * 0.55;
  const many = Math.round(count * (off / 56) ** 2);
  for (let index = 0; index < many; index++) {
    const bright = random() ** 3;
    speck(
      [middle + spread(wide), low + random() * high, far - random() * 6],
      off * (0.0011 + bright * 0.0016),
      scale([0.8, 0.85, 1.1], 1.6 + bright * 2.4),
      0.9,
      { motion: MOTION.twinkle, phase: random() },
    );
  }
}

/** A glow along the horizon, brightest low down. */
function horizon(
  { random, spread, speck }: Sculptor,
  { middle, far, low = 10 }: Place,
  colour: Vec3,
) {
  for (let index = 0; index < 70; index++) {
    const high = random() ** 2 * 9;
    speck(
      [middle + spread(70), low - 2 + high, far - random() * 4],
      4 + random() * 5,
      scale(colour, 1 - high / 12),
      0.5,
    );
  }
}

/** Lays the sky out around `middle`, across, at depth `far`, for the hour. */
export function sky(sculpt: Sculptor, place: Place): Sky {
  const { random, spread, speck } = sculpt;
  const { middle, far, low = 10, hour } = place;
  if (hour === "day") {
    horizon(sculpt, place, [0.05, 0.06, 0.07]);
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
    stars(sculpt, place, Math.floor((place.stars ?? 220) * 0.25));
    horizon(sculpt, place, random() < 0.5 ? [0.2, 0.08, 0.03] : [0.18, 0.05, 0.07]);
    const sun: Vec3 = [middle + spread(18), low + 0.5 + random() * 2, far + 2];
    speck(sun, 1.4, [2.4, 1.3, 0.5], 1);
    speck(sun, 4.5, [0.5, 0.2, 0.06], 0.6);
    return {
      light: {
        at: add(sun, [0, 8, 30]),
        colour: scale([1.4, 0.6, 0.25], 1.3),
        reach: 140,
        period: 50,
        scouts: [],
      },
      colour: hex(random() < 0.5 ? "#2a2440" : "#30283a"),
      ambient: [0.035, 0.03, 0.045],
    };
  }
  stars(sculpt, place, place.stars ?? 220);
  if (random() < 0.2) return { light: undefined, colour: undefined, ambient: undefined };
  const moon: Vec3 = [middle + spread(14), low + 1 + random() * 5, far + 2];
  const size = 0.9 + random() * 0.8;
  speck(moon, size, [2.2, 2.3, 2.4], 1);
  speck(moon, size * 2.2, [0.3, 0.36, 0.5], 0.6);
  speck(moon, size * 6, [0.08, 0.1, 0.16], 0.5);
  return {
    light: { at: add(moon, [0, 20, 22]), colour: MOONLIGHT, reach: 95, period: 40, scouts: [] },
    colour: undefined,
    ambient: undefined,
  };
}
