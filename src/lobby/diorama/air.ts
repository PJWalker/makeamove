/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama, Mood } from "./diorama";
import { blend, linear } from "./kit";
import type { Vec3 } from "./kit";
import motes from "./motes";
import vapour from "./vapour";
import { add, scale } from "./vec";

/*
 * What hangs in a scene's air, in the colours of its light: mist lying over
 * the ground, dust turning in the light, snow and rain on the wind, and
 * embers or spores rising.
 */

/** The colours vapour takes in a mood: where the light strikes it, and where it lies in its own shade. */
export function airTones({ haze, sun }: Mood, bright = 1) {
  const glow = haze.scatter ? scale(haze.scatter.colour, 0.35) : ([0, 0, 0] as const);
  const lit = add(haze.colour, sun ? scale(sun.colour, sun.strength * 0.09) : [0, 0, 0]);
  return {
    lit: scale(add(lit, glow), bright),
    shade: scale(haze.colour, 0.62 * bright),
  };
}

/** Mist lying over the ground in long banks, one behind another, drifting by. */
export function mistBanks(
  d: Diorama,
  {
    tones,
    ground = 0,
    tall = 3.2,
    near = -4,
    far = -34,
    count = 4,
    thick = 0.5,
    wind = 1,
  }: {
    tones: { lit: Vec3; shade: Vec3 };
    /** How high the ground is, for a scene all on one level, or at each distance back. */
    ground?: number | ((z: number) => number);
    tall?: number;
    near?: number;
    far?: number;
    count?: number;
    thick?: number;
    wind?: -1 | 1;
  },
) {
  for (let bank = 0; bank < count; bank++) {
    const back = 1 - bank / Math.max(1, count - 1);
    const z = near + (far - near) * back;
    const height = tall * (0.7 + back * 0.9);
    vapour(d, {
      at: [0, (typeof ground === "number" ? ground : ground(z)) + height * 0.36, z],
      size: [70 + back * 90, height],
      ...tones,
      stands: true,
      thick: thick * (0.62 + back * 0.5),
      cover: 0.62,
      soft: 0.6,
      drift: wind * d.between(0.25, 0.5),
      grain: 5 + back * 7,
    });
  }
}

/** Snow on the wind: fine flakes far off, and a few large ones close by. */
export function snowfall(
  d: Diorama,
  {
    from,
    to,
    wind,
    heavy = false,
    colour = linear("#dfe9fb"),
  }: { from: Vec3; to: Vec3; wind: Vec3; heavy?: boolean; colour?: Vec3 },
) {
  const blown = { from, to, colours: [colour, scale(colour, 0.6)], crisp: 0.65 };
  motes(d, { ...blown, count: heavy ? 2600 : 1300, radius: 0.028, wind, wander: 0.35 });
  motes(d, {
    ...blown,
    from: [from[0] * 0.4, from[1], 0],
    count: heavy ? 90 : 45,
    radius: 0.05,
    wind: scale(wind, 1.2),
    wander: 0.5,
    crisp: 0.15,
  });
}

/** Rain slanting by in streaks, warm and cool. */
export function rainfall(d: Diorama, { heavy, wind }: { heavy: boolean; wind: -1 | 1 }) {
  const cool = linear("#9fd0ee");
  motes(d, {
    count: heavy ? 2400 : 1500,
    from: [-22, -4, -30],
    to: [22, 13, 9],
    colours: [scale(cool, 0.34), scale(cool, 0.2), scale(linear("#f0bc88"), 0.24)],
    radius: 0.011,
    long: heavy ? 42 : 32,
    wind: heavy ? [wind * 3.4, -17, 0.6] : [wind * 1.3, -12, 0.3],
    wander: 0,
    crisp: 0.4,
  });
}

/** Dust hanging in the air, winking as it turns in the light. */
export function dust(
  d: Diorama,
  {
    from,
    to,
    colour,
    count = 420,
    radius = 0.014,
  }: { from: Vec3; to: Vec3; colour: Vec3; count?: number; radius?: number },
) {
  motes(d, {
    count,
    from,
    to,
    colours: [colour, scale(colour, 0.5)],
    radius,
    wind: [0.06, 0.03, 0.02],
    wander: 0.35,
    twinkle: [0.9, 0.8],
  });
}

/** Embers riding up off something burning, gusting to one side, burning brighter and duller. */
export function embers(
  d: Diorama,
  {
    from,
    to,
    count = 260,
    radius = 0.02,
    colours = [
      [5, 1.5, 0.28],
      [3.4, 0.7, 0.1],
      [6, 2.6, 0.7],
    ],
    rise = 0.9,
    gust = 0.35,
  }: {
    from: Vec3;
    to: Vec3;
    count?: number;
    radius?: number;
    colours?: readonly Vec3[];
    rise?: number;
    gust?: number;
  },
) {
  motes(d, {
    count,
    from,
    to,
    colours,
    radius,
    wind: [gust, rise, 0.1],
    wander: 0.55,
    twinkle: [3.2, 0.75],
    crisp: 0.35,
  });
}

/** Lights wandering slowly through the dark, each glowing and fading: fireflies, or spores. */
export function glimmers(
  d: Diorama,
  {
    from,
    to,
    colours,
    count = 90,
    radius = 0.05,
  }: { from: Vec3; to: Vec3; colours: readonly Vec3[]; count?: number; radius?: number },
) {
  motes(d, {
    count,
    from,
    to,
    colours,
    radius,
    wind: [0.05, 0.05, 0],
    wander: 0.9,
    twinkle: [1.5, 1],
  });
}

/** The colour of dust in a mood's light. */
export const dustColour = ({ sun, haze }: Mood, bright = 1): Vec3 =>
  scale(blend(haze.colour, sun?.colour ?? haze.colour, 0.7), bright);
