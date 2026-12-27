/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Around, Haze, Scatter } from "./celBits";
import { blend, linear } from "./kit";
import type { Vec3 } from "./kit";
import { scale } from "./vec";

/** The light of the sun or moon, which casts hard shadows. */
export interface Sun {
  /** Where the light comes from, as a direction towards it. */
  from: Vec3;
  colour: Vec3;
  strength: number;
}

/** The light everywhere: from the sky above, and bounced off the ground below. */
export interface Ambience {
  sky: Vec3;
  ground: Vec3;
  strength: number;
}

export interface Mood {
  haze: Haze;
  sun?: Sun | undefined;
  ambience: Ambience;
  /** How strong rim lights are, from 0 to 1. */
  rim: number;
}

export type Hour = "dawn" | "day" | "dusk" | "night";
export type Weather =
  | "aurora"
  | "clear"
  | "eclipse"
  | "fireworks"
  | "mist"
  | "rain"
  | "storm"
  | "twoSuns";

export interface SkyOrb {
  x: number;
  y: number;
  radius: number;
  colour: string;
  glow: readonly string[];
  moon?: boolean;
  eclipse?: boolean;
}

export interface SkySpec {
  /** Colours from the top of the sky down to the horizon, as CSS hex. */
  bands: readonly string[];
  /** Where the horizon is, in metres up the back of the page. */
  horizon?: number | undefined;
  /** A sun or moon: where it is across and up, how big, its colour, and the steps of glow about it. */
  orb?: SkyOrb | undefined;
  /** Optional second sun of a contrasting colour (for two-suns weather). */
  secondOrb?: SkyOrb | undefined;
  /** Optional tint colour the sky backing shifts toward halfway through the scene. */
  shiftTint?: readonly [number, number, number] | undefined;
  stars?: number | undefined;
  /** Clouds: their colours, how much of the sky the high ones cover (0 to 1), and how high they're heaped on the horizon. */
  clouds?: { lit: string; shade: string; cover: number; heaped: number } | undefined;
  aurora?: readonly string[] | undefined;
}

/** Turns one glow in the air into another, or fades it if there's nothing to turn into. */
function shiftScatter(from: Scatter | undefined, to: Scatter | undefined, t: number) {
  if (!from) return undefined;
  if (!to) return { ...from, colour: scale([...from.colour], 1 - t) };
  return {
    towards: blend([...from.towards], [...to.towards], t),
    colour: blend([...from.colour], [...to.colour], t),
  };
}

/** Smoothly interpolates `from` toward `to` (or applies a subtle ambient contrast shift if `to` is omitted). */
export function shiftMood(
  from: Mood,
  to: Mood | undefined,
  t: number,
): {
  haze: Haze;
  around: Around;
  rim: number;
  sun?: { colour: Vec3; from: Vec3; strength: number };
} {
  if (to) {
    const str = from.ambience.strength + (to.ambience.strength - from.ambience.strength) * t;
    return {
      haze: {
        colour: blend(from.haze.colour, to.haze.colour, t),
        start: from.haze.start + (to.haze.start - from.haze.start) * t,
        density: from.haze.density + (to.haze.density - from.haze.density) * t,
        most: from.haze.most + (to.haze.most - from.haze.most) * t,
        scatter: shiftScatter(from.haze.scatter, to.haze.scatter, t),
      },
      around: {
        sky: scale(blend(from.ambience.sky, to.ambience.sky, t), str),
        ground: scale(blend(from.ambience.ground, to.ambience.ground, t), str),
      },
      rim: from.rim + (to.rim - from.rim) * t,
      ...(from.sun && to.sun
        ? {
            sun: {
              colour: blend(from.sun.colour, to.sun.colour, t),
              from: blend(from.sun.from, to.sun.from, t),
              strength: from.sun.strength + (to.sun.strength - from.sun.strength) * t,
            },
          }
        : {}),
    };
  }
  const { sky, ground, strength } = from.ambience;
  return {
    haze: from.haze,
    around: {
      sky: scale(
        [sky[0] * (1 - 0.18 * t), sky[1] * (1 - 0.1 * t), sky[2] * (1 + 0.12 * t)],
        strength,
      ),
      ground: scale(
        [ground[0] * (1 + 0.14 * t), ground[1] * (1 - 0.04 * t), ground[2] * (1 - 0.16 * t)],
        strength,
      ),
    },
    rim: Math.min(1, from.rim + 0.12 * t),
  };
}

const OVERCAST_PALETTES = {
  storm: {
    overcast: linear("#1c2444"),
    bands: ["#120c28", "#1d2a58", "#23526e", "#8e4e3a", "#e4964c"],
    cloudLit: "#e0844a",
    cloudShade: "#1a1438",
    rimBoost: 0.35,
    hazeMix: 0.65,
    densityScale: 1.25,
    skyFill: linear("#346894"),
    groundFill: linear("#8c4424"),
    ambienceScale: 0.86,
  },
  rain: {
    overcast: linear("#2e3e62"),
    bands: ["#16284c", "#344272", "#585686", "#c47c6e", "#f0b476"],
    cloudLit: "#eb9a78",
    cloudShade: "#282e52",
    rimBoost: 0.25,
    hazeMix: 0.48,
    densityScale: 1.18,
    skyFill: linear("#3e7498"),
    groundFill: linear("#6a384e"),
    ambienceScale: 0.92,
  },
} as const;

/** Special astronomical / multicolour weather modes: two coloured suns, solar eclipse, aurora, or fireworks. */
function celestialWeather(
  spec: SkySpec,
  mood: Mood,
  weather: "aurora" | "eclipse" | "fireworks" | "twoSuns",
): { spec: SkySpec; mood: Mood } {
  if (weather === "fireworks") {
    return {
      spec: {
        ...spec,
        bands: ["#040610", "#080c1e", "#0e142c", "#141c38", "#1c2444"],
        orb: undefined,
        stars: 170,
        aurora: undefined,
        clouds: spec.clouds
          ? { ...spec.clouds, lit: "#242c4c", shade: "#0a0d1c", cover: 0.42 }
          : undefined,
      },
      mood: {
        ...mood,
        rim: 0.9,
        haze: { colour: linear("#0c1224"), start: 4.5, density: 0.04, most: 0.86 },
        sun: {
          from: [0.25, 0.85, -0.2],
          colour: linear("#5c78c8"),
          strength: 0.75,
        },
        ambience: {
          sky: linear("#22305a"),
          ground: linear("#1a1628"),
          strength: 0.62,
        },
      },
    };
  }
  if (weather === "twoSuns") {
    const baseX = spec.orb?.x ?? 22;
    const baseY = Math.max(12, spec.orb?.y ?? 22);
    return {
      spec: {
        ...spec,
        bands: ["#1a2254", "#36468a", "#6e5490", "#d47664", "#f8be72"],
        orb: {
          x: baseX,
          y: baseY,
          radius: 4.6,
          colour: "#ffdf78",
          glow: ["#ffb84a", "#f07c48", "#c44e6a"],
        },
        secondOrb: {
          x: -baseX * 0.75,
          y: baseY + 8,
          radius: 3.1,
          colour: "#8cf4ff",
          glow: ["#44d8ff", "#3888e8", "#5848b8"],
        },
        clouds: spec.clouds ? { ...spec.clouds, lit: "#ffd08c", shade: "#36508a" } : undefined,
      },
      mood: {
        ...mood,
        rim: 1,
        haze: { colour: linear("#b87c86"), start: 4.5, density: 0.036, most: 0.82 },
        sun: {
          from: [Math.sign(baseX) * 0.8, 0.48, -0.25],
          colour: linear("#ffb864"),
          strength: 3.1,
        },
        ambience: {
          sky: linear("#48b4e6"),
          ground: linear("#a85842"),
          strength: 1.32,
        },
      },
    };
  }
  if (weather === "eclipse") {
    const ex = spec.orb?.x ?? 14;
    const ey = Math.max(18, spec.orb?.y ?? 24);
    return {
      spec: {
        ...spec,
        bands: ["#070514", "#161036", "#2e1a54", "#6e2e62", "#c86c48"],
        orb: {
          x: ex,
          y: ey,
          radius: 5.4,
          colour: "#06050c",
          glow: ["#ffe08a", "#b45cf0", "#4080e0"],
          eclipse: true,
        },
        stars: 140,
        clouds: spec.clouds ? { ...spec.clouds, lit: "#d88a68", shade: "#140e28" } : undefined,
      },
      mood: {
        ...mood,
        rim: 1,
        haze: { colour: linear("#362048"), start: 4, density: 0.04, most: 0.86 },
        sun: {
          from: [Math.sign(ex) * 0.65, 0.55, -0.35],
          colour: linear("#ffd27c"),
          strength: 2.2,
        },
        ambience: {
          sky: linear("#5c3a94"),
          ground: linear("#5a2c38"),
          strength: 0.95,
        },
      },
    };
  }
  return {
    spec: {
      ...spec,
      bands: ["#050a1c", "#0c1c38", "#142c50", "#1e3a5c", "#2d3c68"],
      orb: undefined,
      stars: 180,
      aurora: ["#3aff9a", "#4ae0ff", "#b86aff", "#ff5ca8"],
      clouds: spec.clouds
        ? { ...spec.clouds, lit: "#48a898", shade: "#141a34", cover: 0.42 }
        : undefined,
    },
    mood: {
      ...mood,
      rim: 1,
      haze: { colour: linear("#1e364c"), start: 4, density: 0.04, most: 0.85 },
      sun: {
        from: [0.35, 0.85, -0.2],
        colour: linear("#66ffbe"),
        strength: 2.1,
      },
      ambience: {
        sky: linear("#38c4a8"),
        ground: linear("#72387c"),
        strength: 1.28,
      },
    },
  };
}

/** Adjusts an outdoor sky and mood for mist, rain, storm, two suns, eclipse, or aurora. */
export default function weatherMood(
  spec: SkySpec,
  mood: Mood,
  weather: Weather,
): { spec: SkySpec; mood: Mood } {
  if (weather === "clear") return { spec, mood };
  if (
    weather === "twoSuns" ||
    weather === "eclipse" ||
    weather === "aurora" ||
    weather === "fireworks"
  ) {
    return celestialWeather(spec, mood, weather);
  }
  if (weather === "mist") {
    return {
      spec,
      mood: {
        ...mood,
        rim: Math.min(1, mood.rim + 0.22),
        haze: {
          colour: blend(mood.haze.colour, linear("#9e7aa8"), 0.28),
          start: Math.max(1.5, mood.haze.start * 0.58),
          density: mood.haze.density * 1.4,
          most: Math.min(0.92, mood.haze.most + 0.06),
        },
        sun: mood.sun
          ? {
              ...mood.sun,
              colour: blend(mood.sun.colour, linear("#ffbe76"), 0.35),
              strength: mood.sun.strength * 0.82,
            }
          : undefined,
        ambience: {
          sky: blend(mood.ambience.sky, linear("#5690c2"), 0.35),
          ground: blend(mood.ambience.ground, linear("#8c4a5e"), 0.32),
          strength: mood.ambience.strength * 1.05,
        },
      },
    };
  }
  const palette = OVERCAST_PALETTES[weather];
  const sun =
    weather === "storm"
      ? {
          from: mood.sun?.from ?? ([0.65, 0.75, -0.25] as Vec3),
          colour: linear("#8cd8ff"),
          strength: 2.3,
        }
      : {
          from: mood.sun?.from ?? ([-0.55, 0.55, -0.45] as Vec3),
          colour: linear("#ffae5c"),
          strength: (mood.sun?.strength ?? 1.4) * 0.85,
        };
  return {
    spec: {
      ...spec,
      bands: palette.bands,
      orb: undefined,
      stars: undefined,
      aurora: undefined,
      clouds: spec.clouds
        ? {
            ...spec.clouds,
            lit: palette.cloudLit,
            shade: palette.cloudShade,
            cover: weather === "storm" ? 0.95 : 0.85,
            heaped: spec.clouds.heaped * 1.3,
          }
        : undefined,
    },
    mood: {
      ...mood,
      rim: Math.min(1, mood.rim + palette.rimBoost),
      haze: {
        colour: blend(mood.haze.colour, palette.overcast, palette.hazeMix),
        start: Math.max(2, mood.haze.start * 0.72),
        density: mood.haze.density * palette.densityScale,
        most: 0.9,
      },
      sun,
      ambience: {
        sky: blend(mood.ambience.sky, palette.skyFill, 0.58),
        ground: blend(mood.ambience.ground, palette.groundFill, 0.55),
        strength: mood.ambience.strength * palette.ambienceScale,
      },
    },
  };
}
