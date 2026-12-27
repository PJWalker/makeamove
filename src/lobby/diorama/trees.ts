/* eslint-disable @typescript-eslint/no-magic-numbers */
import { blend, linear, shade } from "./kit";
import type { DioramaHost, Piece, Vec3 } from "./kit";
import { anyWay, Blades, leafage, squareTo } from "./leaves";
import { fbm, noise2 } from "./noise";
import { cross, unit } from "./solid";
import { smoothed, swept } from "./sweep";
import type { Knot } from "./sweep";
import { add, scale } from "./vec";

/*
 * Trees, each grown for itself: a trunk flaring into roots, limbs that fork
 * and wander towards the light, and leaves massed about their ends.
 */

/** How finely a tree is made, from 0 (far away) to 1 (close by). */
interface Grown {
  height?: number;
  detail?: number;
}

const UP: Vec3 = [0, 1, 0];

interface Bark {
  low: Vec3;
  high: Vec3;
}

/** Bark: dark at the foot and in its furrows, mossy to the north, paler as it climbs. */
function barkAt({ low, high }: Bark, tall: number, moss?: Vec3) {
  return (at: Vec3) => {
    const up = Math.min(1, Math.max(0, at[1] / tall));
    const mottle = fbm(at[0] * 3 + at[1] * 0.4, at[2] * 3 - at[1] * 0.3, 5);
    const bark = shade(blend(low, high, up ** 0.7), (mottle - 0.5) * 0.9);
    if (!moss) return bark;
    const green = Math.max(0, 1 - at[1] / 1.9) * Math.max(0, mottle * 2.2 - 0.6);
    return blend(bark, moss, Math.min(0.85, green));
  };
}

/** A trunk's cross-section: ridged like bark, and spreading into `roots` at its foot. */
function rootedSection(seed: number, roots: number, flare: number) {
  return (angle: number, along: number) => {
    const root = Math.max(0, Math.cos(angle * roots + noise2(angle, 1, seed) * 1.5)) ** 1.6;
    const foot = Math.max(0, 1 - along / 0.5) ** 2.4;
    const ridge = 0.12 * Math.sin(angle * 5 + along * 5) + 0.06 * Math.sin(angle * 8 - along * 9);
    return 1 + ridge + foot * (0.35 + root * flare);
  };
}

/** Where a limb ends, and which way it was going. */
interface Tip {
  at: Vec3;
  way: Vec3;
  /** Whether it's a last twig, rather than where a limb forks. */
  twig: boolean;
}

interface Limb {
  from: Vec3;
  way: Vec3;
  length: number;
  radius: number;
  forks: number;
}

interface Habit {
  paint: (at: Vec3) => Vec3;
  /** How much limbs bend about, turn up towards the light, and spread where they fork. */
  wander: number;
  rise: number;
  spread: number;
  /** How many sides a limb has at its thickest. */
  around: number;
  tips: Tip[];
}

/** Grows a limb and whatever forks from it, gathering where its twigs end. */
function grow(piece: Piece, limb: Limb, habit: Habit) {
  const d = piece.diorama;
  const { from, length, radius, forks } = limb;
  const knots: Knot[] = [{ at: from, radius }];
  let { way } = limb;
  let at = from;
  const joints = forks > 0 ? 3 : 2;
  for (let joint = 1; joint <= joints; joint++) {
    way = unit(add(add(way, scale(anyWay(d), habit.wander)), scale(UP, habit.rise)));
    at = add(at, scale(way, length / joints));
    knots.push({ at, radius: radius * (1 - (joint / joints) * (forks > 0 ? 0.42 : 0.86)) });
  }
  piece.solid(
    swept(smoothed(knots, forks > 0 ? 3 : 2), {
      around: Math.max(4, habit.around - (2 - Math.min(2, forks)) * 2),
      section: (angle) => 1 + 0.12 * Math.sin(angle * 3 + length * 9),
    }),
    habit.paint,
    { finish: "bark" },
  );
  habit.tips.push({ at: knots[joints]!.at, way, twig: forks === 0 });
  if (forks <= 0) return;
  const children = 2 + (d.random() < 0.55 ? 1 : 0);
  const turn = d.between(0, Math.PI * 2);
  for (let child = 0; child < children; child++) {
    const start = child === 0 ? knots[joints]! : knots[joints - 1]!;
    const angle = turn + (child / children) * Math.PI * 2 + d.between(-0.3, 0.3);
    const side = squareTo(way);
    const across = cross(way, side);
    const out = add(scale(side, Math.cos(angle)), scale(across, Math.sin(angle)));
    grow(
      piece,
      {
        from: start.at,
        way: unit(add(way, scale(out, habit.spread * d.between(0.75, 1.25)))),
        length: length * d.between(0.62, 0.82),
        radius: start.radius * 0.78,
        forks: forks - 1,
      },
      habit,
    );
  }
}

/** A trunk rising `tall`, leaning and winding a little, thickest at its foot; the knots along it. */
function trunkOf(
  d: DioramaHost,
  { tall, radius, wind }: Record<"radius" | "tall" | "wind", number>,
) {
  const knots: Knot[] = [{ at: [0, -0.35, 0], radius: radius * 1.12 }];
  for (let joint = 0; joint <= 4; joint++) {
    const up = joint / 4;
    knots.push({
      at: [d.between(-wind, wind) * up, Math.max(0.12, up * tall), d.between(-wind, wind) * up],
      radius: radius * (1 - up * 0.42),
    });
  }
  return knots;
}

/** An old oak: a buttressed trunk, limbs flung wide, and its leaves in banks one above another. */
export function oak(
  piece: Piece,
  { height = 6, leaves = linear("#3f7a3a"), detail = 1 }: Grown & { leaves?: Vec3 } = {},
) {
  const d = piece.diorama;
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  const paint = barkAt(
    { low: linear("#2c211b"), high: linear("#6d5842") },
    height,
    shade(leaves, -0.9),
  );
  const tall = height * d.between(0.34, 0.42);
  const trunk = trunkOf(d, { tall, radius: height * 0.052, wind: height * 0.035 });
  piece.solid(
    swept(smoothed(trunk, 4), {
      around: detail > 0.5 ? 18 : 9,
      section: rootedSection(d.roll(999), 5, 1.9),
    }),
    piece.rooted(paint, 0.3),
    { finish: "bark" },
  );
  const tips: Tip[] = [];
  const crown = trunk.at(-1)!;
  const limbs = 4 + d.roll(2);
  const turn = d.between(0, 6);
  for (let limb = 0; limb < limbs; limb++) {
    const angle = turn + (limb / limbs) * Math.PI * 2 + d.between(-0.35, 0.35);
    const lean = d.between(0.55, 1.15);
    const start = trunk[limb % 2 === 0 ? 5 : 4]!;
    grow(
      piece,
      {
        from: start.at,
        way: unit([Math.cos(angle) * lean, d.between(0.6, 1), Math.sin(angle) * lean]),
        length: height * d.between(0.2, 0.27),
        radius: crown.radius * 0.7,
        forks: detail > 0.5 ? 2 : 1,
      },
      { paint, wander: 0.34, rise: 0.12, spread: 0.72, around: 8, tips },
    );
  }
  const lit = blend(shade(leaves, 0.95), linear("#f0d878"), 0.22);
  const share = detail > 0.5 ? 1 : 0.42;
  for (const tip of tips) {
    const size = height * d.between(0.105, 0.15) * (tip.twig ? 1 : 0.7) * (detail > 0.5 ? 1 : 1.25);
    piece.solid(
      leafage(d, {
        at: add(tip.at, scale(tip.way, size * 0.35)),
        radius: [size * d.between(1.15, 1.5), size * d.between(0.62, 0.85), size * 1.25],
        sprigs: Math.round(112 * share * (tip.twig ? 1 : 0.7)),
        leaf: height * (detail > 0.5 ? 0.031 : 0.062),
        slim: 0.62,
        colour: shade(leaves, d.between(-0.16, 0.12)),
        lit,
      }),
      "own",
      { finish: "foliage" },
    );
  }
}

/** A birch: a slim white stem, scored black, leaning with its neighbours, its leaves hung in light veils. */
export function birch(
  piece: Piece,
  { height = 7, leaves = linear("#8fae4a"), detail = 1 }: Grown & { leaves?: Vec3 } = {},
) {
  const d = piece.diorama;
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  const seed = d.roll(999);
  const paint = (at: Vec3) => {
    const turn = Math.atan2(at[2], at[0]);
    const score = noise2(turn * 1.3 + 9, at[1] * 9, seed);
    const foot = Math.max(0, 1 - at[1] / 0.9);
    const bark = blend(
      linear("#f0e8da"),
      linear("#b9a894"),
      noise2(turn + 5, at[1] * 1.5, seed + 1),
    );
    return blend(bark, linear("#2b2522"), Math.min(0.92, Math.max(0, score - 0.66) * 6 + foot));
  };
  for (let stem = 0; stem < (d.random() < 0.4 ? 2 : 1); stem++) {
    const tall = height * d.between(0.86, 1);
    const [leanX, leanZ] = [d.between(-0.1, 0.1) + stem * 0.16, d.between(-0.08, 0.08)];
    const stemAt = (up: number): Vec3 => [
      stem * 0.22 + leanX * up * up * tall + Math.sin(up * 7 + seed) * 0.05,
      up * tall - 0.2,
      leanZ * up * tall,
    ];
    const rings = detail > 0.5 ? 24 : 9;
    const knots = Array.from({ length: rings }, (_, index) => {
      const up = index / (rings - 1);
      return { at: stemAt(up), radius: height * 0.0165 * (1 - up * 0.86) };
    });
    piece.solid(swept(knots, { around: 9, section: rootedSection(seed, 3, 0.7) }), paint, {
      finish: "bark",
    });
    const lit = blend(shade(leaves, 0.8), linear("#fff0a0"), 0.3);
    const twigs = detail > 0.5 ? 15 : 8;
    for (let twig = 0; twig < twigs; twig++) {
      const up = 0.36 + (twig / twigs) * 0.62;
      const angle = twig * 2.4 + seed;
      const reach = height * (0.24 - up * 0.17) * d.between(0.8, 1.2);
      const from = stemAt(up);
      const to = add(from, [Math.cos(angle) * reach, reach * 0.55, Math.sin(angle) * reach]);
      const over = add(to, [
        Math.cos(angle) * reach * 0.4,
        -reach * 0.35,
        Math.sin(angle) * reach * 0.4,
      ]);
      const radius = height * 0.0052;
      piece.solid(
        swept(
          smoothed(
            [
              { at: from, radius },
              { at: to, radius: radius * 0.6 },
              { at: over, radius: 0.004 },
            ],
            3,
          ),
          { around: 4 },
        ),
        linear("#4b3a32"),
        { finish: "bark" },
      );
      const size = height * d.between(0.062, 0.088);
      piece.solid(
        leafage(d, {
          at: add(to, [0, -size * 0.4, 0]),
          radius: [size * 1.15, size * 1.3, size * 1.15],
          sprigs: detail > 0.5 ? 84 : 30,
          leaf: height * (detail > 0.5 ? 0.021 : 0.036),
          slim: 0.68,
          hang: 0.9,
          colour: shade(leaves, d.between(-0.25, 0.15)),
          lit,
        }),
        "own",
        { finish: "foliage" },
      );
    }
  }
}

/** One of a pine's boughs: sweeping out and down, then up at its end, hung along both sides with needles. */
function needleBough(
  d: DioramaHost,
  blades: Blades,
  {
    from,
    angle,
    reach,
    droop,
    tone,
    snow,
    detail,
  }: {
    from: Vec3;
    angle: number;
    reach: number;
    droop: number;
    tone: (light: number) => Vec3;
    snow: Blades | undefined;
    detail: number;
  },
) {
  const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
  const side: Vec3 = [-out[2], 0, out[0]];
  const twigs = detail > 0.5 ? 9 : 5;
  const spine = (t: number): Vec3 =>
    add(from, [
      out[0] * reach * t,
      reach * droop * (-1.15 * t + 0.62 * t ** 3) + Math.sin(t * 3) * 0.03,
      out[2] * reach * t,
    ]);
  for (let twig = 0; twig <= twigs; twig++) {
    const t = 0.12 + (twig / twigs) * 0.88;
    const foot = spine(t);
    // Each side's twigs, shortening towards the tip, with a few hanging below.
    const length = reach * (0.46 * (1 - t * 0.72)) * d.between(0.75, 1.2) + 0.05;
    for (const hand of [-1, 1, 0]) {
      const forward = hand === 0 ? 0.35 : 0.62;
      const sideways = hand * d.between(0.75, 1.05);
      const fall = hand === 0 ? -0.85 : d.between(-0.42, -0.12);
      const way = unit([
        out[0] * forward + side[0] * sideways,
        fall,
        out[2] * forward + side[2] * sideways,
      ]);
      const wide = length * (detail > 0.5 ? 0.5 : 0.66);
      const flat = unit(cross(way, hand === 0 ? out : UP));
      const normal = unit([out[0] * 0.55 + way[0] * 0.3, 0.8, out[2] * 0.55 + way[2] * 0.3]);
      const light = Math.min(1, 0.25 + t * 0.7 + (hand === 0 ? -0.35 : 0));
      const tip = add(foot, scale(way, length));
      blades.blade(
        [foot, add(add(foot, scale(way, length * 0.55)), [0, 0.03, 0]), add(tip, [0, -0.04, 0])],
        { side: flat, wide, normal },
        (along) => shade(tone(light * (0.45 + 0.55 * along)), d.between(-0.12, 0.12)),
      );
      if (snow && hand !== 0 && d.random() < 0.86) {
        const lift: Vec3 = [0, 0.055, 0];
        snow.blade(
          [
            add(foot, lift),
            add(add(foot, scale(way, length * 0.5)), [0, 0.1, 0]),
            add(tip, [0, -0.03, 0]),
          ],
          { side: flat, wide: wide * 0.86, normal: unit(add(normal, [0, 0.9, 0])) },
          (along) => blend(linear("#f4f7ff"), linear("#cfdaee"), along * 0.7),
        );
      }
    }
  }
}

/** A mountain pine: a straight mast, its boughs in uneven whorls that sweep down and lift at their ends, some lost to the wind. */
export function pine(
  piece: Piece,
  {
    height = 6,
    leaves = linear("#24503a"),
    snow = false,
    detail = 1,
  }: Grown & { leaves?: Vec3; snow?: boolean } = {},
) {
  const d = piece.diorama;
  piece.body.rotation.set(
    d.between(-0.04, 0.04),
    d.between(0, Math.PI * 2),
    d.between(-0.05, 0.05),
  );
  const seed = d.roll(999);
  const bend = d.between(-0.03, 0.03) * height;
  const mast = (up: number): Vec3 => [bend * up * up, up * height, Math.sin(up * 4 + seed) * 0.05];
  piece.solid(
    swept(
      Array.from({ length: 9 }, (_, index) => ({
        at: add(mast(index / 8), [0, index === 0 ? -0.35 : 0, 0]),
        radius: height * 0.021 * (1 - (index / 8) * 0.9) + 0.008,
      })),
      { around: detail > 0.5 ? 10 : 6, section: rootedSection(seed, 4, 1.1) },
    ),
    piece.rooted(barkAt({ low: linear("#2a1d18"), high: linear("#6b4a38") }, height), 0.25),
    { finish: "bark" },
  );
  const deep = blend(shade(leaves, -1.25), linear("#0c1c26"), 0.35);
  const lit = blend(shade(leaves, 0.75), linear("#a9c06a"), 0.22);
  const tone = (light: number) => blend(deep, lit, light);
  const needles = new Blades();
  const drifts = snow ? new Blades() : undefined;
  const whorls = detail > 0.5 ? 17 : 10;
  for (let whorl = 0; whorl < whorls; whorl++) {
    const t = whorl / (whorls - 1);
    const up = 0.15 + t ** 0.92 * 0.81;
    const boughs = t > 0.85 ? 5 : 7;
    for (let bough = 0; bough < boughs; bough++) {
      // The lowest boughs die back, and the wind takes the odd one.
      if (d.random() < (t < 0.12 ? 0.45 : 0.1)) continue;
      needleBough(d, needles, {
        from: mast(up + d.between(-0.012, 0.012)),
        angle: (bough / boughs) * Math.PI * 2 + whorl * 0.83 + d.between(-0.2, 0.2),
        reach: height * (0.27 * (1 - t) ** 0.72 + 0.026) * d.between(0.72, 1.16),
        droop: d.between(0.32, 0.6) * (1 - t * 0.45),
        tone,
        snow: drifts,
        detail,
      });
    }
  }
  // The leader, reaching up past the last whorl.
  const top = mast(0.95);
  for (let index = 0; index < 5; index++) {
    const angle = (index / 5) * Math.PI * 2;
    needles.blade(
      [
        top,
        add(top, [Math.cos(angle) * 0.07, height * 0.035, Math.sin(angle) * 0.07]),
        add(top, [0, height * 0.085, 0]),
      ],
      {
        side: [-Math.sin(angle), 0, Math.cos(angle)],
        wide: 0.09,
        normal: unit([Math.cos(angle), 0.6, Math.sin(angle)]),
      },
      (along) => tone(0.5 + along * 0.5),
    );
  }
  piece.solid(needles.solid(), "own", { finish: "foliage" });
  if (drifts) piece.solid(drifts.solid(), "own", { finish: "foliage" });
}

/** A dead tree, bleached and split by lightning, its limbs clawing upwards. */
export function deadTree(piece: Piece, { height = 5, detail = 1 }: Grown = {}) {
  const d = piece.diorama;
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  const paint = barkAt({ low: linear("#2b2523"), high: linear("#8d8072") }, height);
  const trunk = trunkOf(d, { tall: height * 0.55, radius: height * 0.055, wind: height * 0.07 });
  piece.solid(
    swept(smoothed(trunk, 4), {
      around: detail > 0.5 ? 14 : 8,
      section: rootedSection(d.roll(999), 4, 1.8),
    }),
    piece.rooted(paint, 0.25),
    { finish: "bark" },
  );
  const limbs = 4 + d.roll(2);
  for (let limb = 0; limb < limbs; limb++) {
    const start = trunk[3 + (limb % 3)]!;
    const angle = limb * 2.4 + d.between(-0.4, 0.4);
    grow(
      piece,
      {
        from: start.at,
        way: unit([Math.cos(angle), d.between(0.35, 1), Math.sin(angle)]),
        length: height * d.between(0.2, 0.3),
        radius: start.radius * 0.62,
        forks: 2,
      },
      { paint, wander: 0.55, rise: 0.22, spread: 0.85, around: 7, tips: [] },
    );
  }
}
