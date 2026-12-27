/* eslint-disable @typescript-eslint/no-magic-numbers */
import heavensMaterial, { ORB_KINDS, SKY_BACK } from "./heavens";
import { plane } from "./solids";
import { scale } from "./vec";
import type { Diorama, Mood } from "./diorama";
import { blend, linear } from "./kit";
import type { Vec3 } from "./kit";
import weatherMood from "./skyMoods";
import type { Hour, SkyOrb, SkySpec, Weather } from "./skyMoods";

export type { Hour, SkyOrb, SkySpec, Weather } from "./skyMoods";

/*
 * The sky behind a diorama, painted on the back of the page: colour shading
 * smoothly down to the horizon, a sun or moon that lights the scene, clouds,
 * and, by night, stars and sometimes an aurora (heavens.ts paints them).
 */

const SPAN = { left: -240, right: 240, low: -40, high: 160 };
/** How much light a bright star gives, and how many of them make a full night sky. */
const FULL_STARS = 160;

function orbKind({ eclipse, moon }: SkyOrb) {
  if (eclipse) return ORB_KINDS.eclipse;
  return moon ? ORB_KINDS.moon : ORB_KINDS.sun;
}

/** An orb's lanes for the sky's material: where it is, its colour, and its glow's. */
function orbLanes(orb: SkyOrb | undefined) {
  if (!orb) return { place: [0, 0, 1, ORB_KINDS.none], tone: [0, 0, 0, 1], glow: [0, 0, 0, 1] };
  const kind = orbKind(orb);
  return {
    place: [orb.x, orb.y, orb.radius, kind],
    tone: [...linear(orb.colour), 1],
    glow: [...linear(orb.glow[0] ?? orb.colour), 1],
  };
}

/** Paints the sky for `d` (heavens.ts), its bands of colour running down to the horizon. */
export function sky(d: Diorama, spec: SkySpec) {
  const horizon = spec.horizon ?? 0;
  const colours = spec.bands.map((hex) => linear(hex));
  const top = SPAN.high * 0.6;
  /** The sky's colour at a height: the bands blend smoothly, changing fastest near the horizon. */
  const skyAt = (y: number): Vec3 => {
    const up = Math.min(1, Math.max(0, (y - horizon) / (top - horizon))) ** 0.45;
    const along = (1 - up) * (colours.length - 1);
    const below = Math.floor(along);
    return blend(
      colours[below] ?? [0, 0, 0],
      colours[Math.min(colours.length - 1, below + 1)] ?? [0, 0, 0],
      along - below,
    );
  };
  const heavens = d.adopt(heavensMaterial());
  const piece = d.piece([0, 0, 0], { materials: { glow: heavens } });
  const backing = plane({
    width: SPAN.right - SPAN.left,
    height: SPAN.high - SPAN.low,
    widthSegments: 1,
    heightSegments: 60,
  });
  backing.translate(0, (SPAN.high + SPAN.low) / 2, 0);
  piece.glow(backing, (at) => skyAt(at[1]), { at: [0, 0, SKY_BACK] });
  d.backdrop = colours.at(-1) ?? [0, 0, 0];

  const [first, second] = [orbLanes(spec.orb), orbLanes(spec.secondOrb)];
  heavens.data["skyOrbToneA"] = first.tone;
  heavens.data["skyOrbGlowA"] = first.glow;
  heavens.data["skyOrbToneB"] = second.tone;
  heavens.data["skyOrbGlowB"] = second.glow;
  const { clouds } = spec;
  heavens.data["skyCloudLit"] = [...linear(clouds?.lit ?? "#000"), clouds?.cover ?? -2];
  heavens.data["skyCloudShade"] = [...linear(clouds?.shade ?? "#000"), horizon];
  const [stars, aurora] = [(spec.stars ?? 0) / FULL_STARS, spec.aurora ? 1 : 0];
  d.onPose((seconds) => {
    heavens.data["skyState"] = [seconds, stars, aurora, clouds?.heaped ?? 0];
  });
  // As the hour turns, the sun sinks or the moon climbs, and the sky takes on the next hour's cast.
  d.onTimeShift((t) => {
    const sunk = (orb: SkyOrb | undefined) => (orb?.moon ? 4.5 : -4) * t;
    const [ax = 0, ay = 0, ...restA] = first.place;
    const [bx = 0, by = 0, ...restB] = second.place;
    heavens.data["skyOrbA"] = [ax, ay + sunk(spec.orb), ...restA];
    heavens.data["skyOrbB"] = [bx, by + sunk(spec.secondOrb), ...restB];
    const [red, green, blue] = spec.shiftTint ?? [1, 1, 1];
    const cast: Vec3 = [1 + (red - 1) * t, 1 + (green - 1) * t, 1 + (blue - 1) * t];
    heavens.baseColor = [...cast, 1];
    d.skyMaterial.baseColor = [...cast, 1];
  });
  if (spec.orb) d.lightAt = [spec.orb.x, spec.orb.y, SKY_BACK];
  return piece;
}

/**
 * Lights a mood from where its sun or moon hangs: ahead of the party and off
 * to its side, so they stand against the light, edged with it, their shadows
 * reaching back towards the viewer, and the air glows round it.
 */
function lit({ spec, mood }: { spec: SkySpec; mood: Mood }, strength: number) {
  const { orb } = spec;
  if (!orb || !mood.sun) return { spec, mood };
  const side = orb.x < 0 ? -1 : 1;
  return {
    spec,
    mood: {
      ...mood,
      sun: { ...mood.sun, from: [side * 0.72, Math.max(0.36, orb.y / 60), -0.62] as Vec3 },
      haze: {
        ...mood.haze,
        // Clear air about the party, who stand against the far haze.
        start: mood.haze.start + 3,
        density: mood.haze.density * 0.82,
        scatter: {
          towards: [orb.x, orb.y - 2, SKY_BACK] as Vec3,
          colour: scale(linear(orb.glow[0] ?? orb.colour), strength),
        },
      },
    },
  };
}

const HOUR_SHIFT_TINTS: Record<Hour, readonly [number, number, number]> = {
  dawn: [1.12, 1.06, 1.02],
  day: [1.22, 0.78, 0.58],
  dusk: [0.46, 0.52, 0.78],
  night: [1.45, 1.18, 0.95],
};

const NEXT_HOUR: Record<Hour, Hour> = {
  dawn: "day",
  day: "dusk",
  dusk: "night",
  night: "dawn",
};

function nightOutdoors(
  d: Diorama,
  side: number,
  {
    clouds,
    stars,
    aurora,
    weather,
  }: { clouds: boolean; stars: number; aurora: boolean; weather: Weather },
) {
  const blood = weather === "clear" && d.random() < 0.3;
  const spec: SkySpec = {
    bands: blood
      ? ["#0b0610", "#1c0a14", "#36101a", "#5a1a1e", "#7a2a22"]
      : ["#060a1c", "#0b1430", "#122046", "#1c2f5c", "#2c4270"],
    orb: blood
      ? {
          x: side * d.between(16, 30),
          y: d.between(14, 22),
          radius: 13,
          colour: "#e8523e",
          glow: ["#c33a30", "#9a2a28", "#6e1e22"],
          moon: true,
        }
      : {
          x: side * d.between(38, 54),
          y: d.between(26, 38),
          radius: 5.6,
          colour: "#f1f0e0",
          glow: ["#5a6c98", "#3e5080", "#2a3a68"],
          moon: true,
        },
    stars,
    clouds: clouds
      ? {
          lit: blood ? "#6a2a2a" : "#4a5a86",
          shade: blood ? "#2a0e14" : "#1a2446",
          cover: 0.5,
          heaped: 26,
        }
      : undefined,
    aurora: aurora && !blood ? ["#3aff9a", "#5ad0ff", "#9a6aff"] : undefined,
  };
  const mood: Mood = {
    haze: { colour: linear(blood ? "#4a1a1e" : "#1e2c52"), start: 4, density: 0.045, most: 0.88 },
    sun: {
      from: [side * 0.75, 0.6, 0.1],
      colour: linear(blood ? "#ff6a50" : "#a8c0ff"),
      strength: blood ? 1.8 : 1.4,
    },
    ambience: {
      sky: linear(blood ? "#6a2a3a" : "#3a4c8a"),
      ground: linear("#2a2638"),
      strength: 1.2,
    },
    rim: 1,
  };
  return weatherMood(spec, mood, weather);
}

function hourBase(
  d: Diorama,
  {
    hour,
    side,
    clouds,
    stars,
    aurora,
    weather,
  }: {
    hour: Hour;
    side: number;
    clouds: boolean;
    stars: number;
    aurora: boolean;
    weather: Weather;
  },
) {
  if (hour === "dawn") {
    const spec: SkySpec = {
      bands: ["#384a82", "#58689e", "#8a7ca8", "#c896a4", "#f0b89c", "#fbe0b4"],
      orb: {
        x: side * d.between(24, 42),
        y: d.between(8, 16),
        radius: 4.2,
        colour: "#fff6dc",
        glow: ["#fde0a8", "#f6b8a0", "#cfa0b4"],
      },
      clouds: clouds ? { lit: "#ffe4c8", shade: "#7c729c", cover: 0.62, heaped: 24 } : undefined,
    };
    const mood: Mood = {
      haze: { colour: linear("#d4b4b0"), start: 4, density: 0.042, most: 0.86 },
      sun: { from: [side * 0.85, 0.35, -0.25], colour: linear("#ffdcb0"), strength: 2.8 },
      ambience: { sky: linear("#8a90c8"), ground: linear("#7a685c"), strength: 1.2 },
      rim: 0.75,
    };
    return weatherMood(spec, mood, weather);
  }
  if (hour === "day") {
    const spec: SkySpec = {
      bands: ["#2f6fc0", "#3f84d0", "#5a9ddb", "#7cb6e4", "#a3cfe9", "#cfe6ec"],
      orb: {
        x: side * d.between(42, 58),
        y: d.between(34, 46),
        radius: 3.2,
        colour: "#fff8dc",
        glow: ["#fdf0b8", "#e3ecd0", "#bcdbe6"],
      },
      clouds: clouds ? { lit: "#fbfbf4", shade: "#b8cce0", cover: 0.5, heaped: 34 } : undefined,
    };
    const mood: Mood = {
      haze: { colour: linear("#b6d4e4"), start: 4, density: 0.045, most: 0.85 },
      sun: { from: [side * 0.8, 0.75, 0.05], colour: linear("#fff1d0"), strength: 3 },
      ambience: { sky: linear("#7aa0e0"), ground: linear("#8a7a50"), strength: 1.25 },
      rim: 0.35,
    };
    return weatherMood(spec, mood, weather);
  }
  if (hour === "dusk") {
    const spec: SkySpec = {
      bands: ["#2a2350", "#4b2f63", "#7c3c6a", "#b8516a", "#e2725a", "#f4a25a", "#fbd07a"],
      orb: {
        x: side * d.between(20, 38),
        y: d.between(4, 10),
        radius: 5,
        colour: "#fff0b0",
        glow: ["#ffd27a", "#f7a25e", "#e9785e"],
      },
      clouds: clouds ? { lit: "#ffb27a", shade: "#7a4a78", cover: 0.68, heaped: 26 } : undefined,
    };
    const mood: Mood = {
      haze: { colour: linear("#d9876a"), start: 5, density: 0.036, most: 0.85 },
      sun: { from: [side * 0.9, 0.25, -0.35], colour: linear("#ffb070"), strength: 3.4 },
      ambience: { sky: linear("#7a62c0"), ground: linear("#7a4a4a"), strength: 1.3 },
      rim: 1,
    };
    return weatherMood(spec, mood, weather);
  }
  return nightOutdoors(d, side, { clouds, stars, aurora, weather });
}

/** How brightly the air glows round the sun or moon at each hour. */
const GLOW_BY_HOUR: Record<Hour, number> = { dawn: 0.75, day: 0.4, dusk: 0.85, night: 0.6 };

/** A sky's colours, a sun or moon, and the mood of the light, for an hour out of doors. */
export function outdoors(
  d: Diorama,
  hour: Hour,
  {
    clouds = true,
    stars = 160,
    aurora = false,
    weather = "clear",
  }: { clouds?: boolean; stars?: number; aurora?: boolean; weather?: Weather } = {},
) {
  const side = d.random() < 0.5 ? -1 : 1;
  const opts = { side, clouds, stars, aurora, weather };
  const current = hourBase(d, { hour, ...opts });
  const next = hourBase(d, { hour: NEXT_HOUR[hour], ...opts });
  const glow = GLOW_BY_HOUR[hour];
  const now = lit(current, glow);
  d.setNextMood(lit({ spec: current.spec, mood: next.mood }, glow * 0.7).mood);
  return {
    spec: { ...now.spec, shiftTint: HOUR_SHIFT_TINTS[hour] },
    mood: now.mood,
  };
}

export const HOURS: readonly Hour[] = ["dawn", "day", "dusk", "night"];

/** The side of the picture away from a sky's sun or moon (1 for the right): where to stand whatever lies ahead, so neither hides the other. */
export const awayFromLight = ({ orb }: SkySpec): -1 | 1 => ((orb?.x ?? 1) > 0 ? -1 : 1);
