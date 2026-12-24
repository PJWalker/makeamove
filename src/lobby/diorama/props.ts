/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { cone, cylinder, plane } from "./solids";

import { blend, linear, placed, shade } from "./kit";
import { Solid } from "./solid";
import type { Finish, Piece, Vec3 } from "./kit";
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
  solid: Solid,
  amount: number,
  { seed, scale: stretch = 1.6 }: { seed: number; scale?: number },
) {
  const phases = Array.from(
    { length: 9 },
    (_, index) => (Math.sin((seed + 1) * (index + 3) * 12.9898) * 43_758.545) % (Math.PI * 2),
  );
  const [a = 0, b = 0, c = 0, e = 0, f = 0, g = 0, h = 0, i = 0, j = 0] = phases;
  return solid.moved((at) => {
    const [x, y, z] = scale(at, stretch);
    const bump =
      Math.sin(x * 1.3 + a) * Math.sin(y * 1.1 + b) * Math.sin(z * 1.2 + c) * 0.6 +
      Math.sin(x * 2.9 + e + y * 0.7) * Math.sin(z * 3.1 + f) * 0.3 +
      Math.sin(x * 6.1 + g) * Math.sin(y * 5.7 + h) * Math.sin(z * 6.3 + i + j) * 0.12;
    const wobble = 1 + bump * amount;
    return [at[0] * wobble, at[1] * wobble, at[2] * wobble];
  });
}

/** Ripples a round solid's surface into vertical folds, `count` round it, `depth` deep, as cloth hangs. */
export function folded(
  solid: Solid,
  count: number,
  { depth, phase = 0 }: { depth: number; phase?: number },
) {
  return solid.moved(([x, y, z]) => {
    const angle = Math.atan2(x, z);
    const out = 1 + Math.sin(angle * count + phase + y * 0.8) * depth;
    return [x * out, y, z * out];
  });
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
    const sheet = plane({ width, height: long, widthSegments: 8, heightSegments: 12 });
    sheet.paint(([x, y]) => {
      const across = Math.cos((x / width) * Math.PI) ** 2;
      const down = 0.5 - y / long;
      const strength =
        across * Math.min(1, (1 - down) / 0.35) * (1 - down * 0.5) * Math.min(1, down / 0.15);
      return scale(colour, strength * 0.6);
    });
    sheet.rotateY(spin);
    piece.sheen(sheet, "own", { at, turn });
  }
}

/**
 * A blanket of snow settled on the upward-facing surfaces of a placed `solid`.
 * Returns `undefined` if nothing on the solid faces up enough to hold snow.
 */
export function snowCap(
  solid: Solid,
  {
    colour = linear("#eef3fa"),
    thickness = 0.08,
    threshold = 0.42,
    seed = 0,
  }: { colour?: Vec3; thickness?: number; threshold?: number; seed?: number } = {},
): Solid | undefined {
  const shaped = solid.welded().computeNormals();
  const { indices } = shaped;
  if (!indices) return undefined;
  const { count } = shaped;
  const cover = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    const [x, , z] = shaped.at(index);
    const [, up] = shaped.normalAt(index);
    const wobble = Math.sin(x * 3.7 + seed) * Math.cos(z * 3.3 - seed * 1.3) * 0.08;
    const raw = Math.min(1, Math.max(0, (up + wobble - threshold) / (1 - threshold)));
    cover[index] = raw * raw * (3 - 2 * raw);
  }
  const remap = new Int32Array(count).fill(-1);
  const positions: number[] = [];
  const keptCover: number[] = [];
  const keptIndices: number[] = [];
  const tuck = thickness * 0.35;
  const take = (index: number) => {
    let next = remap[index]!;
    if (next === -1) {
      next = positions.length / 3;
      remap[index] = next;
      const [px, py, pz] = shaped.at(index);
      const [nx, ny, nz] = shaped.normalAt(index);
      const c = cover[index]!;
      const lift = thickness * c;
      const inset = (1 - Math.min(1, c * 3.5)) * tuck;
      positions.push(
        px + nx * (lift * 0.35 - inset),
        py + lift * 0.85 + ny * (lift * 0.15 - inset),
        pz + nz * (lift * 0.35 - inset),
      );
      keptCover.push(c);
    }
    return next;
  };
  for (let face = 0; face < indices.length; face += 3) {
    const a = indices[face]!;
    const b = indices[face + 1]!;
    const c = indices[face + 2]!;
    if (cover[a]! > 0 || cover[b]! > 0 || cover[c]! > 0) {
      keptIndices.push(take(a), take(b), take(c));
    }
  }
  if (keptIndices.length === 0) return undefined;
  const rim = blend(colour, linear("#b8cce8"), 0.35);
  const cap = new Solid(positions, { indices: keptIndices }).computeNormals();
  cap.paint((_, index) => blend(rim, colour, Math.min(1, keptCover[index]! * 1.6)));
  return cap;
}

/**
 * A rock: a rounded, weathered boulder (or flat-topped slab), flat underneath,
 * lightening where it faces up. Smooth-shaded and finely subdivided, so it
 * reads as stone rather than as a low-poly model.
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
  const spread: [number, number, number, number] = slab
    ? [1.15, 1.75, 1.05, 1.55]
    : [0.9, 1.4, 0.8, 1.2];
  const geometry = lumpy(
    lumpy(
      lumpy(icosahedron({ radius: 1, detail: 4 }), slab ? 0.35 : 0.5, {
        seed: d.roll(9999),
        scale: d.between(1, 1.6),
      }),
      0.1,
      { seed: d.roll(9999), scale: 4 },
    ),
    // Fine pitting and grain, so light breaks up over the surface.
    0.025,
    { seed: d.roll(9999), scale: 11 },
  );
  const topClip = slab ? 0.42 : 99;
  geometry.moved(([x, y, z]) => [x, Math.min(topClip, Math.max(-0.35, y)), z]);
  const capped = top ?? shade(colour, 0.35);
  const height = size * tall * (slab ? 0.65 : 1);
  const shaped = placed(geometry, {
    at: [at[0], at[1] + height * 0.3, at[2]],
    size: [size * d.between(spread[0], spread[1]), height, size * d.between(spread[2], spread[3])],
    turn: [0, d.between(0, 6), d.between(-0.15, 0.15)],
  });
  piece.solid(
    shaped,
    piece.rooted(
      (point) =>
        blend(
          colour,
          capped,
          Math.min(1, Math.max(0, (point[1] - at[1] - height * 0.2) / (height * 0.7))) ** 1.5,
        ),
      height * 0.25,
    ),
    { finish },
  );
  if (snow) {
    const cap = snowCap(shaped, {
      colour: snow === true ? linear("#eef3fa") : snow,
      thickness: 0.07 + size * 0.055,
      seed: d.roll(9999),
    });
    if (cap) piece.solid(cap, "own", { finish: "snow" });
  }
}

/** A crystal's glow: dim and deep at its root at height `base`, brightening up its shaft to a pale tip. */
function crystalGlow(tone: Vec3, base: number, tall: number) {
  return (point: Vec3) =>
    blend(
      shade(tone, -1.6),
      blend(tone, [1, 1, 1], 0.3),
      Math.min(1, Math.max(0, (point[1] - base) / (tall * 1.2))) ** 1.4,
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
    const prism = cylinder({
      radiusTop: radius,
      radiusBottom: radius,
      height: tall,
      radialSegments: 6,
    });
    prism.translate(0, tall / 2, 0);
    const tip = cone({ radius, height: radius * 2.2, radialSegments: 6 });
    tip.translate(0, tall + radius * 1.1, 0);
    const glowing = crystalGlow(tone, base[1], tall);
    piece.crystal(prism, glowing, { at: base, turn: lean });
    piece.crystal(tip, glowing, { at: base, turn: lean });
  }
}
