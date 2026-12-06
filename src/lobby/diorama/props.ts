/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  PlaneGeometry,
} from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";

import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { scale } from "./vec";

/*
 * Things that stand about in the dioramas: rocks, trees, grass, flames,
 * crystals, and the odd thing left lying where it has no business being.
 * Each is built of simple solids pushed and pulled into more natural shapes,
 * coloured in smooth washes, so the lighting can model them as a painter
 * would.
 */

/**
 * Pushes each vertex of a geometry in or out from its centre by smooth,
 * repeatable lumps, `amount` of the way at most: the same for vertices that
 * share a place, so the surface doesn't tear.
 */
export function lumpy(
  geometry: BufferGeometry,
  amount: number,
  { seed, scale: stretch = 1.6 }: { seed: number; scale?: number },
) {
  const position = geometry.getAttribute("position");
  const phases = Array.from(
    { length: 9 },
    (_, index) => (Math.sin((seed + 1) * (index + 3) * 12.9898) * 43_758.545) % (Math.PI * 2),
  );
  const [a = 0, b = 0, c = 0, e = 0, f = 0, g = 0, h = 0, i = 0, j = 0] = phases;
  for (let index = 0; index < position.count; index++) {
    const [x, y, z] = [
      position.getX(index) * stretch,
      position.getY(index) * stretch,
      position.getZ(index) * stretch,
    ];
    const bump =
      Math.sin(x * 1.3 + a) * Math.sin(y * 1.1 + b) * Math.sin(z * 1.2 + c) * 0.6 +
      Math.sin(x * 2.9 + e + y * 0.7) * Math.sin(z * 3.1 + f) * 0.3 +
      Math.sin(x * 6.1 + g) * Math.sin(y * 5.7 + h) * Math.sin(z * 6.3 + i + j) * 0.12;
    const wobble = 1 + bump * amount;
    position.setXYZ(
      index,
      position.getX(index) * wobble,
      position.getY(index) * wobble,
      position.getZ(index) * wobble,
    );
  }
  return geometry;
}

/** Ripples a round solid's surface into vertical folds, `count` round it, `depth` deep, as cloth hangs. */
export function folded(
  geometry: BufferGeometry,
  count: number,
  { depth, phase = 0 }: { depth: number; phase?: number },
) {
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index++) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
    const angle = Math.atan2(x, z);
    const out = 1 + Math.sin(angle * count + phase + y * 0.8) * depth;
    position.setXYZ(index, x * out, y, z * out);
  }
  return geometry;
}

/**
 * A shaft of light falling through the air from above, `long` metres from top
 * to foot: brightest down its middle and near its top, and fading out softly
 * at its sides and towards its foot, so it has no edges. Two crossed sheets,
 * so it shows from any side.
 */
export function shaft(
  piece: Piece,
  {
    at,
    width,
    long,
    colour,
    turn = [0, 0, 0],
  }: { at: Vec3; width: number; long: number; colour: Vec3; turn?: Vec3 },
) {
  for (const spin of [0, Math.PI / 2]) {
    const sheet = new PlaneGeometry(width, long, 8, 12);
    const position = sheet.getAttribute("position");
    const colours = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index++) {
      const across = Math.cos((position.getX(index) / width) * Math.PI) ** 2;
      const down = 0.5 - position.getY(index) / long;
      const strength =
        across * Math.min(1, (1 - down) / 0.35) * (1 - down * 0.5) * Math.min(1, down / 0.15);
      colours.set(scale(colour, strength * 0.6), index * 3);
    }
    sheet.setAttribute("color", new BufferAttribute(colours, 3));
    sheet.rotateY(spin);
    piece.sheen(sheet, "own", { at, turn });
  }
}

/** A rock: a rounded, weathered boulder, flat underneath, its colour lightening where it faces up. */
export function rock(
  piece: Piece,
  {
    at = [0, 0, 0] as Vec3,
    size = 1,
    colour = linear("#6a6270"),
    top = undefined as Vec3 | undefined,
    tall = 1,
  } = {},
) {
  const d = piece.diorama;
  const geometry = lumpy(
    lumpy(new IcosahedronGeometry(1, 5), 0.5, { seed: d.roll(9999), scale: d.between(1, 1.6) }),
    0.1,
    { seed: d.roll(9999), scale: 4 },
  );
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index++)
    position.setY(index, Math.max(-0.35, position.getY(index)));
  const capped = top ?? shade(colour, 0.35);
  const height = size * tall;
  piece.solid(
    geometry,
    piece.rooted(
      (point) =>
        blend(
          colour,
          capped,
          Math.min(1, Math.max(0, (point.y - at[1] - height * 0.2) / (height * 0.7))) ** 1.5,
        ),
      height * 0.25,
    ),
    {
      at: [at[0], at[1] + height * 0.3, at[2]],
      size: [size * d.between(0.9, 1.4), height, size * d.between(0.8, 1.2)],
      turn: [0, d.between(0, 6), d.between(-0.15, 0.15)],
    },
  );
}

/** A crystal's glow: dim and deep at its root at height `base`, brightening up its shaft to a pale tip. */
function crystalGlow(tone: Vec3, base: number, tall: number) {
  return (point: { y: number }) =>
    blend(
      shade(tone, -1.6),
      blend(tone, [1, 1, 1], 0.3),
      Math.min(1, Math.max(0, (point.y - base) / (tall * 1.2))) ** 1.4,
    );
}

/** A cluster of crystals: hexagonal prisms with pointed tips, glowing. */
export function crystals(
  piece: Piece,
  at: Vec3,
  { colour, size = 1, count = 5 }: { colour: Vec3; size?: number; count?: number },
) {
  const d = piece.diorama;
  for (let index = 0; index < count; index++) {
    const tall = size * d.between(0.4, 1.1) * (index === 0 ? 1.4 : 1);
    const radius = size * d.between(0.07, 0.14);
    const lean: Vec3 = [d.between(-0.5, 0.5), 0, d.between(-0.6, 0.6)];
    const tone = blend(colour, [1, 1, 1], d.between(0, 0.35));
    const base: Vec3 = [
      at[0] + d.between(-0.25, 0.25) * size,
      at[1],
      at[2] + d.between(-0.2, 0.2) * size,
    ];
    const prism = new CylinderGeometry(radius, radius, tall, 6);
    prism.translate(0, tall / 2, 0);
    const tip = new ConeGeometry(radius, radius * 2.2, 6);
    tip.translate(0, tall + radius * 1.1, 0);
    const glowing = crystalGlow(tone, base[1], tall);
    piece.crystal(prism, glowing, { at: base, turn: lean });
    piece.crystal(tip, glowing, { at: base, turn: lean });
  }
}
