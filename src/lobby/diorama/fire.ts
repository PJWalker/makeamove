/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
} from "three/webgpu";
import { linear } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { scale } from "./vec";

/*
 * Fire, and the light it gives, as a real flame looks: a core too bright to
 * have much colour, through yellow and orange to a red that thins to nothing
 * at its edge, in a glow lighting the air round it, with sparks rising. All
 * of it adds light to what's behind rather than covering it, so the grade
 * rolls the brightest off and the bloom spreads it.
 */

/** Light that runs through colours as it grows: stops from where it fades out (0) to its brightest (1). */
export type Glow = readonly (readonly [number, Vec3])[];

export const HEAT: Glow = [
  [0, [0, 0, 0]],
  [0.25, [0.45, 0.05, 0.01]],
  [0.5, [1.3, 0.4, 0.07]],
  [0.75, [2.1, 1.3, 0.4]],
  [1, [3, 2.6, 2]],
];

/** The light `glow` gives at `t`, from where it fades out (0) to its brightest (1). */
export function shine(glow: Glow, t: number): Vec3 {
  const clamped = Math.min(1, Math.max(0, t));
  const upper = Math.max(
    1,
    glow.findIndex(([stop]) => stop >= clamped),
  );
  const [high, to] = glow[upper] ?? glow.at(-1)!;
  const [low, from] = glow[upper - 1] ?? glow[0]!;
  const mix = high === low ? 1 : (clamped - low) / (high - low);
  return [
    from[0] + (to[0] - from[0]) * mix,
    from[1] + (to[1] - from[1]) * mix,
    from[2] + (to[2] - from[2]) * mix,
  ];
}

/** The light fire gives off, from where it's hottest (1) to where it fades out (0). */
export const heat = (t: number) => shine(HEAT, t);

/**
 * A flat card of light, facing +z, out to `outline` (a point on its edge for
 * each angle round), in rings from `centre` coloured by `fill` (1 at the
 * centre, 0 at the edge) so it fades softly rather than ending at a line.
 */
function card(
  outline: (angle: number) => [number, number],
  centre: [number, number],
  fill: (inward: number) => Vec3,
) {
  const [rings, around] = [7, 28];
  const positions = [centre[0], centre[1], 0];
  const colours = [...fill(1)];
  for (let ring = 1; ring <= rings; ring++) {
    const out = ring / rings;
    for (let step = 0; step < around; step++) {
      const [x, y] = outline((step / around) * Math.PI * 2);
      positions.push(centre[0] + (x - centre[0]) * out, centre[1] + (y - centre[1]) * out, 0);
      colours.push(...fill(1 - out));
    }
  }
  const index: number[] = [];
  const at = (ring: number, step: number) =>
    ring === 0 ? 0 : 1 + (ring - 1) * around + (step % around);
  for (let ring = 0; ring < rings; ring++) {
    for (let step = 0; step < around; step++) {
      if (ring === 0) index.push(0, at(1, step), at(1, step + 1));
      else
        index.push(
          at(ring, step),
          at(ring + 1, step),
          at(ring + 1, step + 1),
          at(ring, step),
          at(ring + 1, step + 1),
          at(ring, step + 1),
        );
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
  geometry.setAttribute(
    "normal",
    new BufferAttribute(
      new Float32Array(positions.length).map((_, axis) => (axis % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  geometry.setIndex(index);
  return geometry;
}

/** A teardrop of flame `width` across and `height` tall from its base, its tip leaning by `lean`. */
function tongue([width, height]: [number, number], lean: number, fill: (inward: number) => Vec3) {
  const waist = height * 0.2;
  return card(
    (angle) => {
      const up = Math.sin(angle);
      if (up < 0) return [Math.cos(angle) * width, waist + up * waist];
      return [
        Math.cos(angle) * width * (1 - up) ** 0.7 + lean * width * up ** 2,
        waist + up * (height - waist),
      ];
    },
    [lean * width * 0.1, waist * 1.3],
    fill,
  );
}

/** A round glow of `radius`, brightest at its middle, `colour` at its brightest. */
export function halo(radius: number, colour: Vec3, falloff = 2.2) {
  return card(
    (angle) => [Math.cos(angle) * radius, Math.sin(angle) * radius],
    [0, 0],
    (inward) => scale(colour, inward ** falloff),
  );
}

/**
 * A flame: an outer veil of red, a body of orange and yellow, and a core of
 * near white, each licking up and changing shape on every pose, in a glow
 * lighting the air, and sparks rising off it. Returns its part.
 */
export function flame(piece: Piece, at: Vec3, size = 1) {
  const d = piece.diorama;
  const air = piece.part(at);
  air.sheen(halo(0.9 * size, [0.5, 0.2, 0.06]), "own", { at: [0, 0.2 * size, -0.03] });
  const part = piece.part(at);
  const layers: [[number, number], number, number][] = [
    [[0.2, 0.62], 0.55, 0.9],
    [[0.13, 0.44], 0.8, 0.8],
    [[0.06, 0.24], 1, 0.6],
  ];
  for (const [index, [shape, hottest, curve]] of layers.entries()) {
    part.sheen(
      tongue([shape[0] * size, shape[1] * size], d.between(-0.6, 0.6), (inward) =>
        heat(inward ** curve * hottest),
      ),
      "own",
      { at: [0, -0.04 * size, index * 0.004] },
    );
  }
  for (const side of [-1, 1]) {
    part.sheen(
      tongue([0.08 * size, 0.34 * size], side * 0.9, (inward) => heat(inward * 0.5)),
      "own",
      { at: [side * 0.08 * size, -0.02 * size, -0.006] },
    );
  }
  const phase = d.between(0, 10);
  d.onPose((seconds) => {
    const t = seconds * 9 + phase;
    part.body.scale.set(
      1 + Math.sin(t * 1.3) * 0.08,
      1 + Math.sin(t) * 0.16 + Math.sin(t * 2.7) * 0.06,
      1,
    );
    part.body.rotation.z = Math.sin(t * 0.7) * 0.09;
    air.body.scale.setScalar(1 + Math.sin(t * 0.9) * 0.05);
  });
  sparks(piece, at, size);
  return part;
}

/** Sparks rising off a fire at `at`, cooling as they go, and winking out. */
function sparks(piece: Piece, at: Vec3, size: number) {
  const d = piece.diorama;
  for (let index = 0; index < 4; index++) {
    const spark = piece.part(at);
    spark.sheen(new IcosahedronGeometry(0.012 * size, 1), heat(0.7));
    const [speed, drift, phase] = [d.between(0.5, 0.9), d.between(-0.3, 0.3), d.between(0, 10)];
    d.onPose((seconds) => {
      const t = (seconds * speed + phase) % 1;
      spark.hinge.position.set(
        at[0] + (drift * t + Math.sin(seconds * 3 + phase) * 0.04) * size,
        at[1] + (0.3 + t * 0.9) * size,
        at[2],
      );
      spark.hinge.scale.setScalar(1 - t);
    });
  }
}

export const TORCHLIGHT = linear("#ff9a4a");

/** A torch: a stave with a flame on top, and its light. */
export function torch(piece: Piece, hand: Vec3, { lean = 0.15, size = 1, strength = 4 } = {}) {
  const d = piece.diorama;
  const length = 0.62 * size;
  const top: Vec3 = [hand[0] + Math.sin(lean) * length * 0.55, hand[1] + length * 0.5, hand[2]];
  piece.solid(new CylinderGeometry(0.03 * size, 0.022 * size, length, 5), linear("#5a3a24"), {
    at: hand,
    turn: [0, 0, -lean],
  });
  piece.solid(new CylinderGeometry(0.05 * size, 0.04 * size, 0.1 * size, 6), linear("#2e2a2a"), {
    at: [top[0], top[1] - 0.03, top[2]],
  });
  flame(piece, top, size * 0.9);
  d.pointLight([top[0], top[1] + 0.25 * size, top[2]], TORCHLIGHT, {
    strength,
    reach: 8,
    period: d.between(3, 4.6),
    piece,
  });
  return top;
}
