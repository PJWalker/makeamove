/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Outline, extruded } from "../diorama/outline";
import { Solid } from "../diorama/solid";
import { cylinder, lathe } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { blend, shade } from "../diorama/kit";
import { fbm } from "../diorama/noise";
import { lumpy } from "../diorama/props";
import type { DioramaHost, Finish, Paint, Piece, Vec3 } from "../diorama/kit";

/*
 * Pieces the scenes under ground share: rock cut out in flat, rugged layers,
 * standing one behind the other down a passage like the wings of a toy
 * theatre, and arched over it; stalactites and stalagmites; and somewhere for
 * the wisp to fly off to.
 */

/**
 * A rough, natural edge from one point to another, as a list of points
 * between them: broad bulges with smaller ones over them, as weathered rock
 * has, rather than straight cuts. `bulges` is about how many broad ones.
 */
export function rugged(
  d: DioramaHost,
  [from, to]: [[number, number], [number, number]],
  { bulges, rough }: { bulges: number; rough: number },
) {
  const points: [number, number][] = [];
  const steps = Math.max(24, bulges * 22);
  const [nx, ny] = [-(to[1] - from[1]), to[0] - from[0]];
  const length = Math.hypot(nx, ny) || 1;
  const waves = [0.72, 0.21, 0.07].map((share, octave) => ({
    share,
    rate: bulges * 2 ** octave * d.between(0.8, 1.2),
    phase: d.between(0, 6),
  }));
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    const [x, y] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    const wave = waves.reduce(
      (sum, { share, rate, phase }) => sum + share * Math.sin(t * Math.PI * rate + phase),
      0,
    );
    // Pinned at the ends, so neighbouring edges meet.
    const push = rough * wave * Math.sin(t * Math.PI) ** 0.5;
    points.push([x + (nx / length) * push, y + (ny / length) * push]);
  }
  return points;
}

export interface StrataOptions {
  tilt?: number;
  seed?: number;
  warp?: number;
  contrast?: number;
  /** Sharper bedding transitions for layered sedimentary rock. */
  sharp?: boolean;
  /** Darken rock within this height above y = 0 for a damp lower wall band. */
  damp?: number;
}

/** Organic swirling rock strata with broken-colour mineral mottling, as painted stone walls have. */
export function strata(
  bands: readonly Vec3[],
  thick: number,
  options: StrataOptions | number = 0.08,
): Paint {
  const {
    tilt = 0.08,
    seed = 41,
    warp: warpScale = 1.4,
    contrast = 0.45,
    sharp = false,
    damp = 0,
  } = typeof options === "number" ? { tilt: options } : options;
  return (at) => {
    const warp = (fbm(at[0] * 0.28, at[1] * 0.28 + at[2] * 0.2, seed) - 0.5) * thick * warpScale;
    const pos = Math.abs((at[1] + at[0] * tilt + warp) / thick);
    const index = Math.floor(pos) % bands.length;
    const next = (index + 1) % bands.length;
    const frac = pos - Math.floor(pos);
    const smooth = frac * frac * (3 - 2 * frac);
    const mix = sharp ? smooth * smooth * (3 - 2 * smooth) : smooth;
    const base = blend(bands[index] ?? bands[0]!, bands[next] ?? bands[0]!, mix);
    const dab = fbm(at[0] * 0.65 + at[2] * 0.4, at[1] * 0.65, seed + 56);
    let tone = shade(base, (dab - 0.5) * contrast);
    if (damp > 0 && at[1] < damp) {
      const wet = Math.max(0, 1 - Math.max(0, at[1]) / damp);
      tone = shade(tone, -0.35 * wet * wet);
    }
    return tone;
  };
}

export type ArchShape = "fissure" | "lintel" | "vault";

export interface Arch {
  /** Half the width of the opening, and its height. */
  opening: number;
  height: number;
  /** How far the rock reaches out to either side, and how thick it is. */
  reach?: number;
  thick?: number;
  rough?: number;
  /** How many stalactites hang from the arch's crown. */
  hanging?: number;
  /** Crown silhouette: organic vault, pointed natural fissure, or flattened slab lintel. */
  shape?: ArchShape;
  /** Horizontal skew of the arch's apex, in metres. */
  skew?: number;
  finish?: Finish;
  dripFinish?: Finish;
}

const SPRING_RANGE: Record<ArchShape, readonly [number, number]> = {
  lintel: [0.68, 0.82],
  fissure: [0.35, 0.5],
  vault: [0.45, 0.65],
};

/** Crown shaping for an arch silhouette. */
function archCrown(archShape: ArchShape, sin: number) {
  if (archShape === "lintel") return { lift: sin ** 0.35, pinch: 1 };
  if (archShape === "fissure") return { lift: sin ** 1.75, pinch: 1 - 0.18 * sin };
  return { lift: sin, pinch: 1 };
}

/**
 * A rib of rock arching over the passage: rounded where it stands out into
 * the way, and running back into the walls before and behind it.
 */
export function arch(
  piece: Piece,
  colour: Paint,
  {
    opening,
    height,
    reach = 6,
    thick = 0.9,
    rough = 0.35,
    hanging = 0,
    shape: archShape = "vault",
    skew = 0,
    finish = "stone",
    dripFinish = finish,
  }: Arch,
) {
  const d = piece.diorama;
  const [lowSpring, highSpring] = SPRING_RANGE[archShape];
  const spring = height * d.between(lowSpring, highSpring);
  const foot = -1.5;
  /** The edge of the opening: up its right side, over its crown, and down its left. */
  const edge = (t: number): [number, number] => {
    const jamb = 0.24;
    if (t < jamb) return [opening, foot + (spring - foot) * (t / jamb)];
    if (t > 1 - jamb) return [-opening, foot + (spring - foot) * ((1 - t) / jamb)];
    const angle = ((t - jamb) / (1 - 2 * jamb)) * Math.PI;
    const { lift, pinch } = archCrown(archShape, Math.sin(angle));
    return [
      Math.cos(angle) * opening * pinch + skew * Math.sin(angle),
      spring + lift * (height - spring),
    ];
  };
  const [along, across] = [96, 20];
  const seed = d.roll(9999);
  const positions: number[] = [];
  const underside: [number, number][] = [];
  for (let step = 0; step <= along; step++) {
    const [ex, ey] = edge(step / along);
    const [fromX, fromY] = [ex, Math.max(0.4, ey - spring * 0.55)];
    const long = Math.hypot(fromX, fromY);
    const [ox, oy] = [fromX / long, fromY / long];
    const lump = (fbm(ex * 0.28 + 5, ey * 0.28, seed) - 0.5) * (1.2 + rough * 4);
    for (let ring = 0; ring <= across; ring++) {
      const v = (ring / across) * 2 - 1;
      const grain = (fbm(ex * 0.9 + v * 2.2, ey * 0.9 - v * 1.7, seed + 1) - 0.5) * rough * 2;
      const out = lump + grain + Math.abs(v) ** 1.9 * reach;
      positions.push(ex + ox * out, ey + oy * out, v * (thick * 1.3 + 0.9));
      if (ring === across / 2) underside.push([ex + ox * out, ey + oy * out]);
    }
  }
  const indices: number[] = [];
  for (let step = 0; step < along; step++) {
    for (let ring = 0; ring < across; ring++) {
      const near = step * (across + 1) + ring;
      const next = near + across + 1;
      indices.push(near, next, near + 1, near + 1, next, next + 1);
    }
  }
  piece.solid(new Solid(positions, { indices }).computeNormals(), colour, { finish });
  for (let drip = 0; drip < hanging; drip++) {
    const x = d.between(-0.75, 0.75) * opening;
    const nearest = underside.toSorted(
      (one, other) => Math.abs(one[0] - x) - Math.abs(other[0] - x),
    )[0] ?? [x, height];
    stalactite(piece, [nearest[0], nearest[1], d.between(-0.15, 0.15) * thick], {
      rock: colour,
      deep: thick,
      finish: dripFinish,
      cluster: d.random() < 0.4,
    });
  }
}

/** The colour `paint` gives at `at`. */
export function paintAt(paint: Paint, at: Vec3): Vec3 {
  if (typeof paint === "function") return paint(at);
  return paint === "own" ? [0.5, 0.5, 0.5] : paint;
}

/** Stalactite shading: rock colour at its root, paler and wetter towards its tip. */
function dripPaint(rock: Paint, top: number, long: number): Paint {
  return (at) => {
    const own = paintAt(rock, at);
    return blend(own, shade(own, 0.35), Math.min(1, Math.max(0, (top - at[1]) / long)) ** 1.5);
  };
}

/**
 * A spire of rock `long`, `radius` thick most of the way, its foot flaring out
 * to `flare` times that so it runs into whatever it grows from, its foot at
 * the origin and its point up. Optional `rings` adds tiered dripstone bulges.
 */
function spire({
  radius,
  long,
  flare,
  rings = 0,
}: {
  radius: number;
  long: number;
  flare: number;
  rings?: number;
}) {
  const steps = rings > 0 ? 22 : 16;
  const profile = Array.from({ length: steps + 1 }, (_, step): [number, number] => {
    const t = step / steps;
    const ring = rings > 0 ? 1 + 0.18 * Math.sin(t * Math.PI * rings) * (1 - t * 0.65) : 1;
    return [radius * ((1 - t) ** 0.9 * ring + flare * (1 - t) ** 7) + 0.001, t * long];
  });
  return lathe([[0.001, -0.3], [radius * (1 + flare), -0.3], ...profile], { segments: 14 });
}

/**
 * A stalactite growing down out of the rock at `from`, `deep` from front to
 * back at most: the rock's own colour where it flares from the ceiling,
 * paler and wetter towards its point.
 */
export function stalactite(
  piece: Piece,
  from: Vec3,
  {
    rock,
    deep,
    finish = "stone",
    cluster = false,
  }: { rock: Paint; deep: number; finish?: Finish; cluster?: boolean },
) {
  const d = piece.diorama;
  const count = cluster ? 2 + d.roll(2) : 1;
  for (let index = 0; index < count; index++) {
    const minor = index > 0;
    const long = minor ? d.between(1, 1.9) : d.between(1.2, 2.9);
    const radius = minor ? d.between(0.05, 0.12) : d.between(0.11, 0.28);
    const flare = minor ? 1.5 : 2.2;
    const rings = !minor && d.random() < 0.45 ? 3 + d.roll(4) : 0;
    const [across, top, depth] = [
      from[0] + (minor ? d.between(-0.28, 0.28) : 0),
      from[1],
      from[2] + (minor ? d.between(-0.18, 0.18) : 0),
    ];
    piece.solid(
      lumpy(spire({ radius, long, flare, rings }), 0.1, { seed: d.roll(999), scale: 3 }),
      dripPaint(rock, top, long),
      {
        at: [across, top + 0.95, depth],
        turn: [Math.PI, 0, d.between(-0.08, 0.08)],
        size: [1, 1, Math.min(1, deep / (2 * radius * (1 + flare)))],
        finish,
      },
    );
  }
}

/** A stalagmite rising at `at` out of the floor, its foot flaring out to meet it. */
export function stalagmite(
  piece: Piece,
  at: Vec3,
  {
    tall,
    colour,
    radius = 0.22,
    finish = "stone",
  }: { tall: number; colour: Vec3; radius?: number; finish?: Finish },
) {
  const d = piece.diorama;
  const rings = d.random() < 0.5 ? 3 + d.roll(4) : 0;
  const paint = piece.rooted(
    (point) => blend(colour, shade(colour, 0.3), Math.min(1, (point[1] - at[1]) / tall)),
    tall * 0.3,
  );
  piece.solid(
    lumpy(spire({ radius, long: tall, flare: 2.4, rings }), 0.1, { seed: d.roll(999), scale: 3 }),
    paint,
    {
      at: [at[0], at[1] - 0.04, at[2]],
      turn: [d.between(-0.06, 0.06), 0, d.between(-0.06, 0.06)],
      finish,
    },
  );
}

/** A fused floor-to-ceiling speleothem column: flared base & capital with a ribbed pinched waist. */
export function speleothem(
  piece: Piece,
  at: Vec3,
  {
    height,
    colour,
    radius = 0.28,
    finish = "limestone",
  }: { height: number; colour: Paint; radius?: number; finish?: Finish },
) {
  const d = piece.diorama;
  const steps = 22;
  const rings = 4 + d.roll(4);
  const phase = d.between(0, 6);
  const profile = Array.from({ length: steps + 1 }, (_, step): [number, number] => {
    const t = step / steps;
    const endFlare = (1 - t) ** 5 * 1.45 + t ** 5 * 1.35;
    const waist = 0.62 + 0.38 * Math.abs(t * 2 - 1) ** 1.3;
    const rib = 1 + 0.16 * Math.sin(t * Math.PI * rings + phase);
    return [radius * (waist * rib + endFlare) + 0.02, t * height];
  });
  const shaft = lumpy(lathe(profile, { segments: 14 }), 0.12, { seed: d.roll(999), scale: 2.4 });
  const paint = (point: Vec3) => {
    const own = paintAt(colour, point);
    const mid = 1 - Math.abs(((point[1] - at[1]) / Math.max(0.5, height)) * 2 - 1);
    return blend(own, shade(own, 0.25), mid * 0.45);
  };
  piece.solid(shaft, paint, {
    at: [at[0], at[1] - 0.15, at[2]],
    turn: [d.between(-0.04, 0.04), d.between(0, 6), d.between(-0.04, 0.04)],
    finish,
  });
}

/** An overhanging sedimentary rock shelf jutting from one wall, with optional hanging stalactites. */
export function shelf(
  piece: Piece,
  colour: Paint,
  {
    side,
    y,
    out = 2.4,
    thick = 0.9,
    depth = 2.6,
    hanging = 0,
    finish = "shale",
    dripFinish = "limestone",
  }: {
    side: -1 | 1;
    y: number;
    out?: number;
    thick?: number;
    depth?: number;
    hanging?: number;
    finish?: Finish;
    dripFinish?: Finish;
  },
) {
  const d = piece.diorama;
  const shape = new Outline();
  shape.moveTo(out * side, y - thick);
  for (const [x, py] of rugged(
    d,
    [
      [out, y - thick],
      [-0.2, y - thick * 0.45],
    ],
    { bulges: 3, rough: 0.25 },
  ))
    shape.lineTo(x * side, py);
  shape.lineTo(-0.35 * side, y);
  shape.lineTo(out * side, y + thick * 0.25);
  const solid = extruded(shape, { depth, curveSegments: 2 });
  const sculpted = lumpy(solid, 0.06, { seed: d.roll(999), scale: 0.85 });
  piece.solid(sculpted, colour, { at: [0, 0, -depth / 2], faceted: true, finish });
  for (let index = 0; index < hanging; index++) {
    stalactite(
      piece,
      [d.between(0.1, out * 0.7) * side, y - thick * 0.55, d.between(-0.35, 0.35) * depth],
      { rock: colour, deep: depth, finish: dripFinish },
    );
  }
}

/** A hanging root or vine, dangling down from `height`. */
export function root(piece: Piece, colour: Vec3, height: number) {
  const d = piece.diorama;
  const long = d.between(0.6, 1.8);
  piece.solid(
    cylinder({ radiusTop: 0.015, radiusBottom: 0.035, height: long, radialSegments: 4 }),
    colour,
    {
      at: [0, height - long / 2, 0],
      turn: [d.between(-0.1, 0.1), 0, d.between(-0.1, 0.1)],
    },
  );
}

/** Places for the wisp to fly off to, down a passage that runs along `path`. */
export function scouting(
  d: Diorama,
  path: (z: number) => number,
  { near = -9, far = -28, wide = 3, low = 1.2, high = 3.4 } = {},
) {
  return Array.from({ length: 12 }, (): Vec3 => {
    const z = d.between(far, near);
    return [path(z) + d.between(-wide, wide), d.between(low, high), z];
  });
}
