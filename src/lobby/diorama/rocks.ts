/* eslint-disable @typescript-eslint/no-magic-numbers */
import { blend, linear, placed, shade } from "./kit";
import type { DioramaHost, Finish, Piece, Vec3 } from "./kit";
import { anyWay } from "./leaves";
import { fbm, noise2 } from "./noise";
import { icosahedron } from "./polyhedra";
import { snowCap } from "./props";
import { Solid, unit } from "./solid";
import { dot } from "./vec";

/*
 * Stones as the weather leaves them: split along flat faces, the edges
 * between them worn round and pale, bedded in layers, and dark in the
 * hollows; and crystals grown in clusters.
 */

/** A stone's shape, about 1 across from its middle, and how worn each corner of it is (0 in a face, 1 on an edge). */
function hewn(d: DioramaHost, { detail, slab }: { detail: number; slab: boolean }) {
  const seed = d.roll(9999);
  // The faces it split along: how far each lies from the middle, and which way it looks.
  const faces = Array.from({ length: 13 }, () => {
    const [x, y, z] = anyWay(d);
    return { way: unit([x, y * 0.75, z]), out: d.between(0.68, 1.12) };
  });
  faces.push(
    { way: unit([d.between(-0.25, 0.25), 1, d.between(-0.25, 0.25)]), out: slab ? 0.42 : 0.86 },
    { way: [0, -1, 0], out: 0.4 },
  );
  const tilt = d.between(-0.4, 0.4);
  const worn: number[] = [];
  const solid = icosahedron({ radius: 1, detail }).welded();
  solid.moved((way) => {
    let sum = 1e-6;
    let most = 0;
    for (const { way: normal, out } of faces) {
      const near = (Math.max(0, dot(way, normal)) / out) ** 13;
      sum += near;
      most = Math.max(most, near);
    }
    // Where two faces share a corner, neither has most of the say.
    const edge = 1 - most / sum;
    worn.push(edge);
    const reach = Math.min(1.35, sum ** (-1 / 13));
    const bed = noise2(5, (way[1] * reach + way[0] * tilt) * 5.5 + 20, seed);
    const pits = fbm(way[0] * 3.4 + 9, way[2] * 3.4 + way[1] * 2.6 + 9, seed + 3) - 0.5;
    const out = reach * (1 + (bed - 0.5) * 0.085 + pits * 0.13);
    return [way[0] * out, way[1] * out, way[2] * out];
  });
  return { solid, worn, seed };
}

/**
 * A rock: a boulder split and weathered (or a flat-topped slab), sunk a
 * little in the ground, paler at its worn edges, with moss, dust or snow
 * (`top`) wherever it faces up.
 */
export function rock(
  piece: Piece,
  {
    at = [0, 0, 0],
    size = 1,
    colour = linear("#6a6270"),
    top,
    tall = 1,
    snow = false,
    finish = "stone",
    slab = false,
  }: {
    at?: Vec3;
    size?: number;
    colour?: Vec3;
    top?: Vec3 | undefined;
    tall?: number;
    snow?: Vec3 | boolean;
    finish?: Finish;
    slab?: boolean;
  } = {},
) {
  const d = piece.diorama;
  let detail = 5;
  if (size > 0.45) detail = 8;
  if (size > 1.1) detail = 12;
  const { solid, worn, seed } = hewn(d, { detail, slab });
  const height = size * tall * (slab ? 0.85 : 1);
  const [wide, deep] = slab
    ? [d.between(1.15, 1.75), d.between(1.05, 1.55)]
    : [d.between(0.95, 1.4), d.between(0.85, 1.2)];
  const shaped = placed(solid, {
    at: [at[0], at[1] + height * 0.3, at[2]],
    size: [size * wide, height, size * deep],
    turn: [d.between(-0.12, 0.12), d.between(0, 6), d.between(-0.18, 0.18)],
  }).computeNormals();
  const capped = top ?? shade(colour, 0.3);
  const pale = blend(shade(colour, 0.7), linear("#d8cdb8"), 0.18);
  let corner = 0;
  const weathered = (point: Vec3) => {
    const [, up] = shaped.normalAt(corner);
    const rise = (point[1] - at[1]) / Math.max(0.01, height);
    const patch = fbm(point[0] * 1.7 + 30, point[2] * 1.7 + point[1] + 30, seed + 7);
    const bed = noise2(3, point[1] * (4 / size) + 20, seed + 9);
    const own = shade(colour, (bed - 0.5) * 0.5 + (patch - 0.5) * 0.55 - Math.max(0, 0.35 - rise));
    const edged = blend(own, pale, Math.min(0.8, Math.max(0, worn[corner]! * 1.5 - 0.12)));
    const lie = Math.min(1, Math.max(0, (up - 0.55 + (patch - 0.5) * 1.1) * 3.2));
    return blend(edged, shade(capped, (patch - 0.5) * 0.5), lie * 0.9);
  };
  const rooted = piece.rooted(weathered, height * 0.22);
  shaped.paint((point, index) => {
    corner = index;
    return rooted(point);
  });
  piece.solid(shaped, "own", { finish });
  if (snow) {
    const cap = snowCap(shaped, {
      colour: snow === true ? linear("#eef3fa") : snow,
      thickness: 0.07 + size * 0.055,
      seed: d.roll(9999),
    });
    if (cap) piece.solid(cap, "own", { finish: "snow" });
  }
}

/** One crystal: six unequal sides rising to a point set off its middle, as quartz grows. */
function quartz(d: DioramaHost, { radius, tall }: { radius: number; tall: number }) {
  const sides = 6;
  const turn = d.between(0, 1);
  const ring = (y: number, share: number, spread: readonly number[]) =>
    Array.from({ length: sides }, (_, side): Vec3 => {
      const angle = turn + (side / sides) * Math.PI * 2;
      const out = radius * share * spread[side]!;
      return [Math.cos(angle) * out, y, Math.sin(angle) * out];
    });
  const spread = Array.from({ length: sides }, () => d.between(0.78, 1.2));
  const shoulders = Array.from({ length: sides }, () => d.between(-0.6, 0.6) * radius);
  const foot = ring(0, 0.82, spread);
  const shoulder = ring(tall, 1, spread).map(([x, y, z], side): Vec3 => [
    x,
    y + shoulders[side]!,
    z,
  ]);
  const tip: Vec3 = [
    d.between(-0.4, 0.4) * radius,
    tall + radius * d.between(1.7, 2.6),
    d.between(-0.4, 0.4) * radius,
  ];
  const corners: Vec3[] = [];
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    const [a, b, c, e] = [foot[side]!, foot[next]!, shoulder[next]!, shoulder[side]!];
    corners.push(a, c, b, a, e, c, e, tip, c);
  }
  return new Solid(corners.flat()).computeNormals();
}

/** A cluster of crystals springing from one root, the tallest near its middle, glowing deep at the root and pale at the tips. */
export function crystals(
  piece: Piece,
  at: Vec3,
  { colour, size = 1, count = 5 }: { colour: Vec3; size?: number; count?: number },
) {
  const d = piece.diorama;
  const shards = Math.round(count * 1.8);
  for (let index = 0; index < shards; index++) {
    // The first few are the great ones; the rest crowd round their feet.
    const great = index < count;
    const out = great ? d.between(0.05, 0.55) : d.between(0.5, 1.15);
    const angle = index * 2.4 + d.between(-0.4, 0.4);
    const tall =
      size * (great ? d.between(0.5, 1.15) : d.between(0.14, 0.34)) * (index === 0 ? 1.35 : 1);
    const radius = size * (great ? d.between(0.08, 0.15) : d.between(0.04, 0.07));
    const tone = blend(colour, [1, 1, 1], d.between(0, 0.3));
    const base: Vec3 = [
      at[0] + Math.cos(angle) * out * 0.3 * size,
      at[1] - 0.04 * size,
      at[2] + Math.sin(angle) * out * 0.3 * size,
    ];
    piece.crystal(
      quartz(d, { radius, tall }),
      (point) => {
        const up = Math.min(1, Math.max(0, (point[1] - base[1]) / (tall * 1.15)));
        return blend(shade(tone, -1.9), blend(tone, [1, 1, 1], 0.42), up ** 1.5);
      },
      { at: base, turn: [Math.sin(angle) * out * 0.62, 0, -Math.cos(angle) * out * 0.62] },
    );
  }
}
