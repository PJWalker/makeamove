/* eslint-disable @typescript-eslint/no-magic-numbers */
import { ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape } from "three/webgpu";
import type { Diorama } from "../diorama/diorama";
import { blend } from "../diorama/kit";
import type { Paint, Piece, Vec3 } from "../diorama/kit";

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
  d: Diorama,
  [from, to]: [[number, number], [number, number]],
  { bulges, rough }: { bulges: number; rough: number },
) {
  const points: [number, number][] = [];
  const steps = Math.max(8, bulges * 8);
  const [nx, ny] = [-(to[1] - from[1]), to[0] - from[0]];
  const length = Math.hypot(nx, ny) || 1;
  const waves = [0.55, 0.3, 0.15].map((share, octave) => ({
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

/** Bands of colour by height, as rock strata: `bands` from the bottom up, each `thick` metres. */
export function strata(bands: readonly Vec3[], thick: number, tilt = 0.08): Paint {
  return (at) =>
    bands[Math.abs(Math.floor((at.y + at.x * tilt) / thick)) % bands.length] ?? bands[0]!;
}

export interface Arch {
  /** Half the width of the opening, and its height. */
  opening: number;
  height: number;
  /** How far the rock reaches out to either side, and how thick it is. */
  reach?: number;
  thick?: number;
  rough?: number;
}

/**
 * A flat of rock with an arched opening through it, standing across the
 * passage: the opening's edges break into shards, as the outer edge does.
 */
export function arch(
  piece: Piece,
  colour: Paint,
  { opening, height, reach = 14, thick = 0.9, rough = 0.35 }: Arch,
) {
  const d = piece.diorama;
  const shape = new Shape();
  const top = height + d.between(3, 6);
  shape.moveTo(-opening - reach, -1);
  for (const [x, y] of rugged(
    d,
    [
      [-opening - reach, -1],
      [-opening - reach * 0.6, top],
    ],
    { bulges: 4, rough: 1.4 },
  ))
    shape.lineTo(x, y);
  shape.lineTo(opening + reach * 0.6, top);
  for (const [x, y] of rugged(
    d,
    [
      [opening + reach * 0.6, top],
      [opening + reach, -1],
    ],
    { bulges: 4, rough: 1.4 },
  ))
    shape.lineTo(x, y);
  shape.lineTo(opening + reach, -1);
  shape.lineTo(opening, -1);
  // The opening: up one side, over the arch, and down the other.
  const spring = height * d.between(0.45, 0.65);
  for (const [x, y] of rugged(
    d,
    [
      [opening, -1],
      [opening * d.between(0.85, 1.05), spring],
    ],
    { bulges: 3, rough: rough * 1.4 },
  ))
    shape.lineTo(x, y);
  const crown = 48;
  const [p1, p2] = [d.between(0, 6), d.between(0, 6)];
  for (let step = 0; step <= crown; step++) {
    const angle = (step / crown) * Math.PI;
    const wobble = rough * (0.7 * Math.sin(angle * 5 + p1) + 0.3 * Math.sin(angle * 13 + p2));
    shape.lineTo(
      Math.cos(angle) * (opening + wobble),
      spring + Math.sin(angle) * (height - spring) + wobble,
    );
  }
  for (const [x, y] of rugged(
    d,
    [
      [-opening * d.between(0.85, 1.05), spring],
      [-opening, -1],
    ],
    { bulges: 3, rough: rough * 1.4 },
  ))
    shape.lineTo(x, y);
  shape.lineTo(-opening, -1);
  const solid = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 2 });
  piece.solid(solid, colour, { at: [0, 0, -thick / 2], faceted: true });
}

/** A flat of rock standing to one side, its inner edge jagged. */
export function wing(
  piece: Piece,
  colour: Paint,
  {
    side,
    height,
    reach = 10,
    thick = 0.8,
  }: { side: -1 | 1; height: number; reach?: number; thick?: number },
) {
  const d = piece.diorama;
  // Drawn mirrored for the left, rather than flipped, so its faces still face out.
  const shape = new Shape();
  shape.moveTo(0, -1);
  const lean = d.between(0.2, 1.4);
  for (const [x, y] of rugged(
    d,
    [
      [0, -1],
      [lean, height],
    ],
    { bulges: 4, rough: 0.8 },
  ))
    shape.lineTo(x * side, y);
  shape.lineTo(reach * side, height + d.between(0, 3));
  shape.lineTo(reach * side, -1);
  const solid = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 2 });
  piece.solid(solid, colour, { at: [0, 0, -thick / 2], faceted: true });
}

/** Stalactites hanging from `height`, and stalagmites rising to meet them, scattered about `at`. */
export function drips(
  piece: Piece,
  colour: Vec3,
  {
    height,
    count = 6,
    spread = 3,
    up = true,
  }: { height: number; count?: number; spread?: number; up?: boolean },
) {
  const d = piece.diorama;
  for (let index = 0; index < count; index++) {
    const at: [number, number] = [d.between(-spread, spread), d.between(-0.6, 0.6)];
    const long = d.between(0.6, 2.2);
    const tone = blend(colour, [0, 0, 0], d.between(0, 0.3));
    piece.solid(new ConeGeometry(d.between(0.12, 0.3), long, 12, 3), tone, {
      at: [at[0], height - long / 2, at[1]],
      turn: [Math.PI, 0, 0],
    });
    if (up && d.random() < 0.5) {
      const tall = d.between(0.3, 1.2);
      piece.solid(new ConeGeometry(d.between(0.15, 0.35), tall, 12, 3), tone, {
        at: [at[0] + d.between(-0.3, 0.3), tall / 2 - 0.05, at[1]],
      });
    }
  }
}

/** A hanging root or vine, dangling down from `height`. */
export function root(piece: Piece, colour: Vec3, height: number) {
  const d = piece.diorama;
  const long = d.between(0.6, 1.8);
  piece.solid(new CylinderGeometry(0.015, 0.035, long, 4), colour, {
    at: [0, height - long / 2, 0],
    turn: [d.between(-0.1, 0.1), 0, d.between(-0.1, 0.1)],
  });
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
