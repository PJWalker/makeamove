/* eslint-disable @typescript-eslint/no-magic-numbers */
import { circle, plane, ring } from "./solids";
import { fbm } from "./noise";
import { scale } from "./vec";
import type { Diorama, Mood } from "./diorama";
import { blend, linear, shade } from "./kit";
import type { Vec3 } from "./kit";
import weatherMood from "./skyMoods";
import type { Hour, SkyOrb, SkySpec, Weather } from "./skyMoods";

export type { Hour, SkyOrb, SkySpec, Weather } from "./skyMoods";

/*
 * The sky behind a diorama, painted on the back of the page: colour shading
 * smoothly down to the horizon, a sun or moon in a soft glow, soft clouds
 * lit from above, and, by night, stars and sometimes an aurora.
 */

/** How far back the sky is painted. */
const BACK = -76;
const SPAN = { left: -240, right: 240, low: -40, high: 160 };

/**
 * A soft cloud, painted on a sheet the sky's colour at its edges: billows of
 * vapour heaped on a flatter base, catching the light on their tops and in
 * shadow beneath, thinning raggedly into the sky about them, so that it has
 * no hard outline. `skyAt` is the sky's colour at a height, and `lift` how
 * high the cloud's base is.
 */
function cloud(
  d: Diorama,
  {
    width,
    lift,
    lit,
    shadow,
    skyAt,
  }: { width: number; lift: number; lit: Vec3; shadow: Vec3; skyAt: (y: number) => Vec3 },
) {
  const count = 5 + d.roll(4);
  const billows = Array.from({ length: count }, (_, index) => {
    const along = index / (count - 1) - 0.5;
    const middle = 1 - Math.abs(along) * 1.4;
    const radius = width * d.between(0.16, 0.24) * (0.5 + middle * 0.6);
    return { x: along * width * 0.75 + d.between(-1, 1), y: radius * d.between(0.1, 0.5), radius };
  });
  const tall = Math.max(...billows.map(({ y, radius }) => y + radius)) + 1;
  const seed = d.roll(9999);
  const sheet = plane({
    width: width + 6,
    height: tall + 3,
    widthSegments: Math.max(12, Math.round(width * 1.1)),
    heightSegments: Math.max(8, Math.round(tall * 1.3)),
  });
  sheet.translate(0, (tall + 3) / 2 - 2, 0);
  return sheet.paint(([x, y]) => {
    let density = 0;
    let rise = 0;
    for (const billow of billows) {
      const reach = 1 - Math.hypot(x - billow.x, (y - billow.y) * 1.15) / billow.radius;
      if (reach > density) [density, rise] = [reach, (y - billow.y) / billow.radius];
    }
    // A flatter base, and ragged, wispy edges.
    density *= Math.min(1, Math.max(0, (y + 0.6) / 1.6));
    density += (fbm(x * 0.35, y * 0.35, seed) - 0.5) * 0.35;
    const cover = Math.min(1, Math.max(0, (density - 0.02) / 0.3)) ** 1.5;
    const light = Math.min(
      1,
      Math.max(0, rise * 0.8 + 0.45 + (fbm(x * 0.2, y * 0.5, seed + 1) - 0.5) * 0.4),
    );
    return blend(skyAt(y + lift), blend(shadow, lit, light), cover);
  });
}

function paintOrb(
  d: Diorama,
  piece: ReturnType<Diorama["skyPiece"]>,
  { orb, zOffset = 0 }: { orb: SkyOrb; zOffset?: number },
) {
  const { x, y, radius, colour, glow, moon, eclipse } = orb;
  const glows = glow.map((hex) => linear(hex));
  const reach = radius * (eclipse ? 6.5 : 4 + glows.length * 1.5);
  const orbPart = piece.part([x, y, BACK + 0.8 + zOffset]);
  orbPart.sheen(
    ring({
      innerRadius: radius * (eclipse ? 0.88 : 0.02),
      outerRadius: reach,
      thetaSegments: 32,
      phiSegments: 12,
    }),
    (at) => {
      const dist = Math.hypot(at[0], at[1]);
      const out = Math.max(0, dist - radius) / Math.max(0.1, reach - radius);
      const along = Math.min(0.999, out) * glows.length;
      const tone = glows[Math.floor(along)] ?? [0, 0, 0];
      const fade = Math.min(1, out * 1.15) ** (eclipse ? 0.45 : 0.6);
      const boost = eclipse ? 2.4 : 1.1;
      return scale(
        blend(blend(tone, glows[Math.floor(along) + 1] ?? tone, along % 1), [0, 0, 0], fade),
        boost,
      );
    },
  );
  if (eclipse) {
    // Blazing solar corona ring + diamond-ring flare around the dark eclipsing moon disc.
    orbPart.sheen(
      ring({
        innerRadius: radius * 0.94,
        outerRadius: radius * 1.32,
        thetaSegments: 32,
        phiSegments: 4,
      }),
      scale(linear("#ffe8a0"), 3.2),
      { at: [0, 0, 0.03] },
    );
    orbPart.sheen(circle({ radius: radius * 0.42, segments: 12 }), scale(linear("#fff6d4"), 3.8), {
      at: [radius * 0.82, radius * 0.56, 0.06],
    });
    orbPart.solid(circle({ radius: radius * 0.96, segments: 24 }), linear("#06050c"), {
      at: [0, 0, 0.05],
    });
  } else {
    orbPart.solid(circle({ radius, segments: 24 }), linear(colour), { at: [0, 0, 0.05] });
  }
  if (moon && !eclipse) {
    for (let crater = 0; crater < 5; crater++) {
      const angle = d.between(0, Math.PI * 2);
      const out = d.between(0.1, 0.65) * radius;
      orbPart.solid(
        circle({ radius: radius * d.between(0.1, 0.22), segments: 12 }),
        shade(linear(colour), -0.35),
        { at: [Math.cos(angle) * out, Math.sin(angle) * out, 0.06] },
      );
    }
  }
  d.onTimeShift((t) => {
    orbPart.hinge.position.y = y + (moon ? 4.5 : -6.5) * t;
  });
}

/** Paints the sky for `d`. */
export function sky(d: Diorama, spec: SkySpec) {
  const piece = d.skyPiece();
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
  // Finely divided, so its gradient matches the clouds' exactly where they thin into it.
  const backing = plane({
    width: SPAN.right - SPAN.left,
    height: SPAN.high - SPAN.low,
    widthSegments: 1,
    heightSegments: 36,
  });
  backing.translate(0, (SPAN.high + SPAN.low) / 2, 0);
  piece.solid(backing, (at) => skyAt(at[1]), { at: [0, 0, BACK] });
  d.backdrop = colours.at(-1) ?? [0, 0, 0];
  const overhead = skyAt(horizon + 20);
  if (spec.stars) {
    const twinkleGroups = Array.from({ length: 3 }, () => piece.part([0, 0, 0]));
    for (let star = 0; star < spec.stars; star++) {
      const at: Vec3 = [
        d.between(SPAN.left, SPAN.right) * 0.6,
        d.between(horizon + 8, 70),
        BACK + 0.6,
      ];
      // A soft point of light, its glow fading out into the sky about it.
      const bright = d.random() < 0.1;
      const size = d.between(0.14, 0.28) * (bright ? 2.1 : 1);
      const reach = size * (bright ? 5.2 : 2.8);
      const colour = scale(blend(overhead, [1, 0.95, 0.85], 0.55 + d.random() * 0.45), 0.9);
      const target = bright ? twinkleGroups[star % twinkleGroups.length]! : piece;
      target.sheen(
        circle({ radius: reach, segments: 8, thetaStart: 0, thetaLength: Math.PI * 2 }),
        (point) => {
          const out = Math.min(1, Math.hypot(point[0] - at[0], point[1] - at[1]) / reach);
          return scale(colour, (1 - out) ** 3);
        },
        { at },
      );
    }
    for (const [index, group] of twinkleGroups.entries()) {
      const speed = 1.4 + index * 0.55;
      const phase = d.between(0, 6);
      d.onPose((seconds) => {
        const pulse = 0.85 + Math.sin(seconds * speed + phase) * 0.15;
        group.body.scale.set(1, pulse, 1);
      });
    }
  }
  if (spec.aurora) {
    const hues = spec.aurora.map((hex) => linear(hex));
    for (let curtain = 0; curtain < 3; curtain++) {
      const hue = hues[curtain % hues.length] ?? [0, 1, 0.5];
      const geometry = plane({ width: 70, height: 1, widthSegments: 40, heightSegments: 8 });
      const base = d.between(18, 30);
      const phase = d.between(0, 6);
      // Brightest just above its lower hem, which is soft, then fading up into the sky.
      geometry.paint(([x, y]) => {
        const row = y + 0.5;
        const ends = Math.min(1, (35 - Math.abs(x)) / 14);
        const strength = Math.min(1, row / 0.12) * (1 - row) ** 1.6 * ends * 0.75;
        return scale(hue, strength * 0.6);
      });
      geometry
        .moved(([x, y, z]) => {
          const fold = Math.sin(x * 0.09 + phase) * 6 + Math.sin(x * 0.23 + phase) * 2;
          const tall = 14 + Math.sin(x * 0.05 + phase * 2) * 5;
          return [x, base + fold + (y + 0.5) * tall, z];
        })
        .computeNormals();
      const homeX = (curtain - 1) * 45 + d.between(-10, 10);
      const part = piece.part([homeX, 0, BACK + 0.4 + curtain * 0.05]);
      part.sheen(geometry, "own");
      const driftSpeed = 0.22 + curtain * 0.09;
      d.onPose((seconds) => {
        part.hinge.position.x = homeX + Math.sin(seconds * driftSpeed + phase) * 5.5;
        part.body.scale.set(1, 0.92 + Math.sin(seconds * (driftSpeed * 1.6) + phase) * 0.14, 1);
      });
    }
  }
  if (spec.orb) paintOrb(d, piece, { orb: spec.orb });
  if (spec.secondOrb) paintOrb(d, piece, { orb: spec.secondOrb, zOffset: 0.14 });
  if (spec.shiftTint) {
    const [tr, tg, tb] = spec.shiftTint;
    d.onTimeShift((t) => {
      d.skyMaterial.baseColor = [1 + (tr - 1) * t, 1 + (tg - 1) * t, 1 + (tb - 1) * t, 1];
    });
  }
  if (spec.clouds) {
    const lit = linear(spec.clouds.lit);
    const shadow = linear(spec.clouds.shade);
    // Evenly spaced round the sky and drifting together, so no cloud's sheet ever covers another's.
    const { count, low, high } = spec.clouds;
    const spacing = 200 / count;
    const speed = d.between(0.2, 0.4);
    for (let index = 0; index < count; index++) {
      const y = d.between(low, high);
      const from = -100 + index * spacing + d.between(0, 2);
      const part = piece.part([from, y, BACK + 0.2 + index * 0.01]);
      part.solid(
        cloud(d, { width: d.between(0.55, 0.8) * (spacing - 6), lift: y, lit, shadow, skyAt }),
        "own",
      );
      d.onPose((seconds) => {
        part.hinge.position.x = ((from + seconds * speed + 100) % 200) - 100;
      });
    }
  }
  // The sky doesn't write depth; it's drawn farthest first, its backing behind its clouds.
  piece.finish();
  return piece;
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
          x: side * d.between(4, 20),
          y: d.between(14, 22),
          radius: 11,
          colour: "#e8523e",
          glow: ["#c33a30", "#9a2a28", "#6e1e22"],
          moon: true,
        }
      : {
          x: side * d.between(18, 40),
          y: d.between(26, 40),
          radius: 3,
          colour: "#f1f0e0",
          glow: ["#5a6c98", "#3e5080", "#2a3a68"],
          moon: true,
        },
    stars,
    clouds: clouds
      ? {
          lit: blood ? "#6a2a2a" : "#4a5a86",
          shade: blood ? "#2a0e14" : "#1a2446",
          count: 6,
          low: 14,
          high: 36,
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
        x: side * d.between(14, 34),
        y: d.between(8, 16),
        radius: 4.2,
        colour: "#fff6dc",
        glow: ["#fde0a8", "#f6b8a0", "#cfa0b4"],
      },
      clouds: clouds
        ? { lit: "#ffe4c8", shade: "#7c729c", count: 8, low: 12, high: 36 }
        : undefined,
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
        x: side * d.between(20, 45),
        y: d.between(34, 46),
        radius: 3.2,
        colour: "#fff8dc",
        glow: ["#fdf0b8", "#e3ecd0", "#bcdbe6"],
      },
      clouds: clouds
        ? { lit: "#fbfbf4", shade: "#b8cce0", count: 9, low: 14, high: 40 }
        : undefined,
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
        x: side * d.between(10, 30),
        y: d.between(4, 10),
        radius: 5,
        colour: "#fff0b0",
        glow: ["#ffd27a", "#f7a25e", "#e9785e"],
      },
      clouds: clouds
        ? { lit: "#ffb27a", shade: "#7a4a78", count: 8, low: 10, high: 34 }
        : undefined,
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
  d.setNextMood(next.mood);
  return {
    spec: { ...current.spec, shiftTint: HOUR_SHIFT_TINTS[hour] },
    mood: current.mood,
  };
}

export const HOURS: readonly Hour[] = ["dawn", "day", "dusk", "night"];
